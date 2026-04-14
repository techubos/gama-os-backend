import { randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { prisma } from '../../config/database.js';
import { emailService } from '../../services/email.service.js';
import { TrialStatus } from '../../types/trial.js';
import { CreateTrialInput } from './trial.schemas.js';
import { AppError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';
import { TRIAL_DAYS } from '../../config/plans.js';
import { PlanType } from '../subscription/enums/plan-type.enum.js';

// ============================================================
// CONSTANTS
// ============================================================
const TOKEN_EXPIRY_HOURS = 24;

// Permissões limitadas para usuários trial
// Em vez de ['*'] (todas), trial tem um subconjunto para testar o sistema
const TRIAL_PERMISSIONS = [
    'dashboard:read',
    'clients:read',
    'clients:create',
    'service_orders:read',
    'service_orders:create',
    'products:read',
    'products:create',
    'sales:read',
    'sales:create',
    'quotes:read',
    'quotes:create',
    'warranties:read',
    'warranties:create',
];
const BCRYPT_ROUNDS = 10;
const SLUG_MAX_RETRIES = 10;

// ============================================================
// TYPES
// ============================================================
export interface CreateTrialResult {
  store: { id: string; slug: string };
  trialLead: { id: string; email: string; name: string };
  confirmationToken: string;
}

export interface ConfirmEmailResult {
  alreadyConfirmed: boolean;
  storeSlug?: string;
}

export interface ResendConfirmationResult {
  sent: boolean;
}

// ============================================================
// SERVICE
// ============================================================
export class TrialService {
  /**
   * Cria Store + User OWNER + TrialLead em transação atômica.
   * Envia e-mail de confirmação (console).
   *
   * @throws {AppError} EMAIL_EXISTS - se e-mail já está cadastrado
   */
  static async createTrial(input: CreateTrialInput & { password: string }): Promise<CreateTrialResult> {
    const {
      name,
      whatsapp,
      email,
      storeName,
      city,
      state,
      howFound,
      businessType,
      technicianCount,
      couponCode,
      utmSource,
      utmMedium,
      utmCampaign,
      utmContent,
      ipAddress,
      userAgent,
      password,
    } = input;

    // 1. Gerar token de confirmação
    const confirmationToken = randomUUID();
    const tokenExpiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);
    const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

    // 2. Transação atômica (slug + email check DENTRO para evitar race)
    const baseSlug = storeName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    let result;
    try {
      result = await prisma.$transaction(async (tx: typeof prisma) => {
        // SECURITY: Slug generation inside transaction — no TOCTOU race
        const generatedSlug = await this.generateUniqueSlug(baseSlug, tx);

        // SECURITY: Check email inside transaction to prevent race condition
        const existingUsers = await tx.user.findMany({
          where: { email },
          select: { id: true },
          take: 1,
        });

        if (existingUsers.length > 0) {
          throw new AppError('Erro ao processar cadastro', 409, 'REGISTRATION_ERROR');
        }

        // Criar Store
      const store = await tx.store.create({
        data: {
          name: storeName,
          slug: generatedSlug,
          planType: PlanType.ESSENCIAL,
          isActive: true,
          utmSource: utmSource || null,
          utmMedium: utmMedium || null,
          utmCampaign: utmCampaign || null,
          utmContent: utmContent || null,
          trialStatus: TrialStatus.PENDING,
          trialStartedAt: null,
          trialEndsAt: null,
        },
      });

      // Hash senha
      const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

      // Criar User OWNER com todas as permissões
      await tx.user.create({
        data: {
          storeId: store.id,
          name,
          email,
          passwordHash,
          role: 'OWNER',
          permissions: TRIAL_PERMISSIONS,
          isActive: true,
        },
      });

      // Criar TrialLead
      const trialLead = await tx.trialLead.create({
        data: {
          storeId: store.id,
          name,
          whatsapp,
          email,
          storeName,
          city,
          state,
          howFound,
          businessType,
          technicianCount: technicianCount?.toString() || null,
          couponCode: couponCode || null,
          utmSource: utmSource || null,
          utmMedium: utmMedium || null,
          utmCampaign: utmCampaign || null,
          utmContent: utmContent || null,
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
          confirmationToken,
          tokenExpiresAt,
          trialStartedAt: new Date(),
          trialEndsAt,
          trialStatus: TrialStatus.PENDING,
        },
      });

      return { store, trialLead, confirmationToken, slug: generatedSlug };
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new AppError('Erro ao processar cadastro', 409, 'REGISTRATION_ERROR');
      }
      throw error;
    }

    // 5. Enviar e-mail de confirmação (não bloqueia se falhar)
    try {
      await emailService.sendConfirmationEmail(
        result.trialLead.email,
        result.trialLead.name,
        result.confirmationToken
      );
    } catch (error) {
      // Não bloqueia o cadastro se e-mail falhar - será reenviado
      logger.error('[TrialService] Failed to send confirmation email', {
        error,
        email: result.trialLead.email,
      });
    }

    logger.info('[TrialService] Trial created', {
      storeId: result.store.id,
      email: result.trialLead.email,
      trialEndsAt,
    });

    return result;
  }

  /**
   * Confirma e-mail via token.
   * Atualiza TrialLead + Store para ACTIVE.
   *
   * @throws {AppError} INVALID_TOKEN - token não encontrado
   * @throws {AppError} TOKEN_EXPIRED - token expirado
   * @throws {AppError} 500 - loja não encontrada (erro interno)
   */
  static async confirmEmail(token: string): Promise<ConfirmEmailResult> {
    const trialLead = await prisma.trialLead.findFirst({
      where: { confirmationToken: token },
    });

    if (!trialLead) {
      throw new AppError('Link inválido ou expirado', 400, 'INVALID_TOKEN');
    }

    if (trialLead.tokenExpiresAt && new Date() > trialLead.tokenExpiresAt) {
      throw new AppError('Link expirado. Solicite um novo link.', 400, 'TOKEN_EXPIRED');
    }

    if (trialLead.trialStatus === TrialStatus.ACTIVE) {
      return { alreadyConfirmed: true };
    }

    const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

    // Buscar store para obter o slug (não usa include para evitar issues de relação)
    const store = await prisma.store.findUnique({
      where: { id: trialLead.storeId },
      select: { id: true, slug: true },
    });

    if (!store) {
      logger.error('[TrialService] Store not found for trial lead', {
        trialLeadId: trialLead.id,
        storeId: trialLead.storeId,
      });
      throw new AppError('Erro interno. Loja não encontrada.', 500);
    }

    // Atualizar COM WHERE clause para garantir single-use do token
    const [updatedLead] = await prisma.$transaction([
      prisma.trialLead.updateMany({
        where: {
          id: trialLead.id,
          confirmationToken: token,
          trialStatus: { not: TrialStatus.ACTIVE },
        },
        data: {
          trialStatus: TrialStatus.ACTIVE,
          emailConfirmedAt: new Date(),
          trialStartedAt: new Date(),
          trialEndsAt,
          confirmationToken: null,
          tokenExpiresAt: null,
        },
      }),
      prisma.store.update({
        where: { id: trialLead.storeId },
        data: {
          trialStatus: TrialStatus.ACTIVE,
          trialStartedAt: new Date(),
          trialEndsAt,
        },
      }),
    ]);

    // Se nenhuma row foi atualizada, outra requisição já confirmou
    if (updatedLead.count === 0) {
      logger.warn('[TrialService] Confirm token race condition detected', { token });
      return { alreadyConfirmed: true };
    }

    logger.info('[TrialService] Email confirmed', {
      storeId: trialLead.storeId,
      email: trialLead.email,
    });

    return { alreadyConfirmed: false, storeSlug: store.slug };
  }

  /**
   * Reenvia e-mail de confirmação.
   * Retorna sempre { sent: true } para não revelar se e-mail existe.
   *
   * @throws {AppError} 500 - erro ao enviar e-mail
   */
  static async resendConfirmation(email: string): Promise<ResendConfirmationResult> {
    const normalizedEmail = email.toLowerCase().trim();

    const trialLead = await prisma.trialLead.findFirst({
      where: { email: normalizedEmail },
    });

    // Não revelar se e-mail existe — adicionar delay fixo para uniformizar tempo de resposta
    if (!trialLead || trialLead.trialStatus !== TrialStatus.PENDING) {
      // SECURITY: Delay fixo para prevnir timing attack (enumeração de e-mails via resposta lenta)
      // CRITICAL 5: Increased to 400ms for better constant-time protection
      await new Promise(resolve => setTimeout(resolve, 400));
      return { sent: true };
    }

    // Gerar novo token
    const confirmationToken = randomUUID();
    const tokenExpiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);

    await prisma.trialLead.update({
      where: { id: trialLead.id },
      data: {
        confirmationToken,
        tokenExpiresAt,
      },
    });

    try {
      await emailService.sendConfirmationEmail(
        trialLead.email,
        trialLead.name,
        confirmationToken
      );
    } catch (error) {
      logger.error('[TrialService] Failed to resend confirmation email', {
        error,
        email: trialLead.email,
      });
      throw new AppError('Erro ao enviar e-mail. Tente novamente.', 500);
    }

    return { sent: true };
  }

  /**
   * Gera slug único verificando no banco.
   * SECURITY: Accepts optional tx for use inside transactions (avoids TOCTOU race).
   */
  private static async generateUniqueSlug(base: string, tx?: typeof prisma): Promise<string> {
    const query = tx ? tx.$queryRaw.bind(tx) : prisma.$queryRaw.bind(prisma);
    let slug = base;
    let counter = 1;

    while (counter <= SLUG_MAX_RETRIES) {
      // SECURITY: Query inside transaction uses same connection — no race window
      const existing = await query<{ id: string }[]>`
        SELECT id FROM "Store" WHERE slug = ${slug} LIMIT 1
      `;
      if (existing.length === 0) return slug;
      slug = `${base}-${counter}`;
      counter++;
    }

    // Final fallback: random suffix
    logger.warn('[TrialService] Slug collision after max retries, using random fallback');
    return `${base}-${Math.random().toString(36).substring(2, 8)}`;
  }
}

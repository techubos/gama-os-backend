import { randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { prisma } from '../../config/database.js';
import { emailService } from '../../services/email.service.js';
import { TrialStatus } from '../../types/trial.js';
import { CreateTrialInput } from './trial.schemas.js';
import { AppError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';
import { TRIAL_DAYS } from '../../config/plans.js';

const TOKEN_EXPIRY_HOURS = 24;

export class TrialService {
  /**
   * Cria Store + User OWNER + TrialLead em transação atômica.
   * Envia e-mail de confirmação (console).
   */
  static async createTrial(input: CreateTrialInput & { password: string }) {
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

    // 1. Verificar e-mail único
    const existingUser = await prisma.user.findFirst({
      where: { email, deletedAt: null },
    });

    if (existingUser) {
      throw new AppError('Já existe conta com este e-mail', 409, 'EMAIL_EXISTS');
    }

    // 2. Gerar token de confirmação
    const confirmationToken = randomUUID();
    const tokenExpiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);
    const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

    // 3. Slug único para a loja
    const baseSlug = storeName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const slug = await this.generateUniqueSlug(baseSlug);

    // 4. Transação atômica
    const result = await prisma.$transaction(async (tx) => {
      // Criar Store
      const store = await tx.store.create({
        data: {
          name: storeName,
          slug,
          plan: 'BASIC',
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
      const passwordHash = await bcrypt.hash(password, 10);

      // Criar User OWNER
      await tx.user.create({
        data: {
          storeId: store.id,
          name,
          email,
          passwordHash,
          role: 'OWNER',
          permissions: JSON.stringify(['*']),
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

      return { store, trialLead, confirmationToken };
    });

    // 5. Enviar e-mail de confirmação (console)
    try {
      await emailService.sendConfirmationEmail(
        result.trialLead.email,
        result.trialLead.name,
        result.confirmationToken
      );
    } catch (error) {
      // Não bloqueia o cadastro se e-mail falhar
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
   */
  static async confirmEmail(token: string) {
    const trialLead = await prisma.trialLead.findFirst({
      where: { confirmationToken: token },
      include: { store: true },
    });

    if (!trialLead) {
      throw new AppError('Link inválido ou expirado', 400, 'INVALID_TOKEN');
    }

    if (trialLead.tokenExpiresAt && new Date() > trialLead.tokenExpiresAt) {
      throw new AppError('Link expirado. Solicite um novo link.', 400, 'TOKEN_EXPIRED');
    }

    if (trialLead.trialStatus === TrialStatus.ACTIVE) {
      // Já confirmado — não fazer nada
      return { alreadyConfirmed: true };
    }

    const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      // Atualizar TrialLead
      prisma.trialLead.update({
        where: { id: trialLead.id },
        data: {
          trialStatus: TrialStatus.ACTIVE,
          emailConfirmedAt: new Date(),
          trialStartedAt: new Date(),
          trialEndsAt,
          confirmationToken: null,
          tokenExpiresAt: null,
        },
      }),
      // Atualizar Store
      prisma.store.update({
        where: { id: trialLead.storeId },
        data: {
          trialStatus: TrialStatus.ACTIVE,
          trialStartedAt: new Date(),
          trialEndsAt,
        },
      }),
    ]);

    logger.info('[TrialService] Email confirmed', {
      storeId: trialLead.storeId,
      email: trialLead.email,
    });

    return { alreadyConfirmed: false, storeSlug: trialLead.store.slug };
  }

  /**
   * Reenvia e-mail de confirmação.
   */
  static async resendConfirmation(email: string) {
    const normalizedEmail = email.toLowerCase().trim();

    const trialLead = await prisma.trialLead.findFirst({
      where: { email: normalizedEmail },
      include: { store: true },
    });

    if (!trialLead) {
      // Não revelar se e-mail existe
      return { sent: true };
    }

    if (trialLead.trialStatus !== TrialStatus.PENDING) {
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
   */
  private static async generateUniqueSlug(base: string): Promise<string> {
    let slug = base;
    let counter = 1;

    while (true) {
      const existing = await prisma.store.findUnique({ where: { slug } });
      if (!existing) return slug;
      slug = `${base}-${counter}`;
      counter++;
    }
  }
}

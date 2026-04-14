import crypto from 'crypto';
import { prisma, unsafePrisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { Prisma } from '@prisma/client';
import { NotFoundError, UnauthorizedError } from '../../utils/errors.js';
import { emailService } from '../../services/email.service.js';

/**
 * Password Reset Service
 *
 * Fluxo:
 * 1. POST /auth/forgot-password → gera token → envia email
 * 2. GET /auth/reset-password/:token → valida token
 * 3. POST /auth/reset-password → valida token + nova senha → marca como usado
 */

const RESET_TOKEN_EXPIRY_HOURS = 1; // Token expira em 1 hora
const RESET_TOKEN_BYTES = 32; // 256 bits de entropia

export class ForgotPasswordService {
  /**
   * Gera token de reset e envia email.
   * Não revela se o email existe ou não (mesma mensagem para todos os casos).
   */
  static async requestReset(email: string, ipAddress?: string, userAgent?: string): Promise<void> {
    const normalizedEmail = email.toLowerCase().trim();

    // Buscar usuário por email (cross-tenant)
    // ⚠️ unsafePrisma: precisa buscar sem storeId para encontrar o usuário
    const users = await unsafePrisma.user.findMany({
      where: { email: normalizedEmail },
      include: { store: true },
      take: 10, // SECURITY: hard limit (email is unique, 10 is defensive upper bound)
    });

    // NÃO revelar se o email existe ou não — mesma mensagem para todos
    // Log interno para auditoria
    if (users.length === 0) {
      logger.warn('Password reset requested for non-existent email', { email: normalizedEmail });
      // Retorna sucesso mesmo assim para não revelar existência do email
      return;
    }

    // Se múltiplas lojas com mesmo email, pegar o primeiro (ou owner)
    const user = users.find(u => u.role === 'OWNER') || users[0];

    if (!user.isActive) {
      logger.warn('Password reset requested for inactive account', { userId: user.id });
      return;
    }

    // Gerar token seguro ANTES de invalidar (para manter atomicidade)
    const token = crypto.randomBytes(RESET_TOKEN_BYTES).toString('hex'); // 64 caracteres hex
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + RESET_TOKEN_EXPIRY_HOURS);

    // SECURITY: Invalidação e criação atômicas para evitar race condition (dois tokens válidos simultaneamente)
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Invalidar tokens de reset anteriores para este usuário
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, isUsed: false },
        data: { isUsed: true }, // Marca como usado (não deleta para manter trilha)
      });

      // Armazenar hash do token
      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
          isUsed: false,
        },
      });
    });

    // Enviar email com link de reset
    const resetUrl = `${env.PUBLIC_WEB_URL}/auth/reset-password/${token}`;

    logger.info('Password reset token generated', {
      userId: user.id,
      storeId: user.storeId,
      email: normalizedEmail,
    });

    // Enviar email (mock ou real dependendo do provider)
    await emailService.sendResetPasswordEmail(
      user.email,
      user.name,
      token,
      resetUrl
    );
  }

  /**
   * Valida se o token é válido (existe, não expirou, não usado).
   * Não revela o motivo da invalidez para não ajudar atacantes.
   */
  static async validateToken(token: string): Promise<{ userId: string; email: string }> {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    const storedToken = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, email: true, isActive: true } } },
    });

    if (!storedToken) {
      logger.warn('Password reset token not found');
      throw new UnauthorizedError('Invalid or expired reset token');
    }

    if (storedToken.isUsed) {
      logger.warn('Password reset token already used', { userId: storedToken.userId });
      throw new UnauthorizedError('Invalid or expired reset token');
    }

    if (storedToken.expiresAt < new Date()) {
      logger.warn('Password reset token expired', { userId: storedToken.userId });
      throw new UnauthorizedError('Invalid or expired reset token');
    }

    if (!storedToken.user.isActive) {
      logger.warn('Password reset for inactive user', { userId: storedToken.userId });
      throw new UnauthorizedError('Invalid or expired reset token');
    }

    return {
      userId: storedToken.user.id,
      email: storedToken.user.email,
    };
  }

  /**
   * Reseta a senha usando o token válido.
   * SECURITY: Entire operation wrapped in transaction to prevent TOCTOU race.
   * SECURITY: User update includes storeId from token lookup to ensure tenant isolation.
   */
  static async resetPassword(token: string, newPassword: string): Promise<void> {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Validar token dentro da transação
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const storedToken = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        include: { user: { select: { id: true, email: true, isActive: true, storeId: true } } },
      });

      if (!storedToken || storedToken.isUsed || storedToken.expiresAt < new Date() || !storedToken.user.isActive) {
        throw new UnauthorizedError('Invalid or expired reset token');
      }

      const userId = storedToken.user.id;
      const storeId = storedToken.user.storeId;

      // Hashear nova senha
      const bcrypt = await import('bcryptjs');
      const passwordHash = await bcrypt.default.hash(newPassword, env.BCRYPT_ROUNDS);

      // Atualizar senha do usuário - SECURITY: includes storeId in WHERE for tenant isolation
      await tx.user.update({
        where: { id: userId, storeId }, // SECURITY: storeId ensures tenant isolation
        data: { passwordHash },
      });

      // Marcar token como usado
      await tx.passwordResetToken.update({
        where: { tokenHash },
        data: { isUsed: true },
      });

      // Invalidar todos os refresh tokens do usuário (logout forçado)
      await tx.refreshToken.updateMany({
        where: { userId, storeId },
        data: { isRevoked: true },
      });

      logger.info('Password reset completed', { userId, storeId });
    });
  }
}

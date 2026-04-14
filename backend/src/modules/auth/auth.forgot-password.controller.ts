import { Request, Response, NextFunction } from 'express';
import { ForgotPasswordService } from './auth.forgot-password.service.js';
import { AppError } from '../../utils/errors.js';

/**
 * Password Reset Controllers
 */
export class ForgotPasswordController {
  /**
   * POST /auth/forgot-password
   * Solicita envio de email de reset de senha.
   * Sempre retorna sucesso para não revelar se email existe.
   */
  static async requestReset(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email } = req.body;

      if (!email) {
        throw new AppError('Email is required', 400, 'VALIDATION_ERROR');
      }

      await ForgotPasswordService.requestReset(
        email,
        req.ip,
        req.get('user-agent')
      );

      // Sempre retorna sucesso — não revela se email existe
      res.json({
        success: true,
        data: {
          message: 'If an account with that email exists, we have sent a password reset link.'
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /auth/reset-password/:token
   * Valida se o token de reset é válido.
   */
  static async validateToken(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // req.params.token pode ser string | string[], normalizamos para string
      const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;

      if (!token) {
        throw new AppError('Token is required', 400, 'VALIDATION_ERROR');
      }

      const { userId, email } = await ForgotPasswordService.validateToken(token);

      res.json({
        success: true,
        data: {
          valid: true,
          userId,
          email, // Para mostrar no formulário de nova senha
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /auth/reset-password
   * Reseta a senha usando o token válido.
   */
  static async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { token, newPassword } = req.body;

      if (!token) {
        throw new AppError('Token is required', 400, 'VALIDATION_ERROR');
      }

      if (!newPassword) {
        throw new AppError('New password is required', 400, 'VALIDATION_ERROR');
      }

      await ForgotPasswordService.resetPassword(token, newPassword);

      res.json({
        success: true,
        data: {
          message: 'Password has been reset successfully. You can now login with your new password.'
        },
      });
    } catch (error) {
      next(error);
    }
  }
}

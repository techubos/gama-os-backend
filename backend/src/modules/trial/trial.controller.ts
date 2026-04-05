import { Request, Response, NextFunction } from 'express';
import { TrialService } from './trial.service.js';
import { createTrialSchema, resendConfirmationSchema } from './trial.schemas.js';
import { AppError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';

export class TrialController {
  /**
   * POST /api/trial/register
   * Criação de trial — pública, com rate limiting via publicLimiter.
   */
  static async register(req: Request, res: Response, next: NextFunction) {
    const ipAddress =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.ip ||
      req.socket.remoteAddress;

    try {
      const validation = createTrialSchema.safeParse(req.body);

      if (!validation.success) {
        const errors = validation.error.flatten().fieldErrors;
        logger.security('Trial registration validation failed', {
          ip: ipAddress,
          errors: Object.keys(errors),
        });
        throw new AppError(
          Object.entries(errors)
            .map(([field, msgs]) => `${field}: ${(msgs as string[]).join(', ')}`)
            .join('; '),
          422,
          'VALIDATION_ERROR'
        );
      }

      const userAgent = req.headers['user-agent'] || undefined;

      // Sanitizar UTMs para prevnir XSS — escapar caracteres especiais HTML
      const sanitize = (str: string | undefined): string | undefined => {
        if (!str) return undefined;
        return str
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#039;')
          .substring(0, 255); // Garantir maxLength
      };

      const utmSource = sanitize(req.query.utm_source as string) || validation.data.utmSource;
      const utmMedium = sanitize(req.query.utm_medium as string) || validation.data.utmMedium;
      const utmCampaign = sanitize(req.query.utm_campaign as string) || validation.data.utmCampaign;
      const utmContent = sanitize(req.query.utm_content as string) || validation.data.utmContent;

      await TrialService.createTrial({
        ...validation.data,
        ipAddress,
        userAgent,
        utmSource,
        utmMedium,
        utmCampaign,
        utmContent,
      });

      logger.security('Trial registration successful', {
        ip: ipAddress,
        email: validation.data.email,
        storeName: validation.data.storeName,
      });

      res.status(201).json({
        success: true,
        message: 'Conta criada. Confirme seu e-mail para continuar.',
      });
    } catch (error) {
      if (error instanceof AppError && error.code === 'EMAIL_EXISTS') {
        logger.security('Trial registration failed - duplicate email', {
          ip: ipAddress,
        });
      }
      next(error);
    }
  }

  /**
   * GET /api/trial/confirm/:token
   * Confirmação de e-mail via token.
   */
  static async confirm(req: Request, res: Response, next: NextFunction) {
    const ipAddress =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.ip ||
      req.socket.remoteAddress;

    try {
      const { token } = req.params;

      if (!token || typeof token !== 'string') {
        logger.security('Trial confirm attempted with invalid token format', {
          ip: ipAddress,
          tokenLength: token?.length || 0,
        });
        return res.redirect('/cadastro/confirmar-email?error=invalid_token');
      }

      const result = await TrialService.confirmEmail(token);

      if (result.alreadyConfirmed) {
        logger.security('Trial confirm attempted on already confirmed account', {
          ip: ipAddress,
        });
      } else {
        logger.security('Trial email confirmed successfully', {
          ip: ipAddress,
          storeSlug: result.storeSlug,
        });
      }

      // Sucesso — redirecionar para onboarding
      return res.redirect('/onboarding');
    } catch (error) {
      const errorMessage = error instanceof AppError ? error.message : 'token_invalido';
      const errorCode = error instanceof AppError ? error.code : 'UNKNOWN';

      logger.security('Trial confirm failed', {
        ip: ipAddress,
        errorCode,
        errorMessage,
      });

      return res.redirect(`/cadastro/confirmar-email?error=${encodeURIComponent(errorMessage)}`);
    }
  }

  /**
   * POST /api/trial/resend-confirmation
   * Reenvia e-mail de confirmação.
   */
  static async resendConfirmation(req: Request, res: Response, next: NextFunction) {
    const ipAddress =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.ip ||
      req.socket.remoteAddress;

    try {
      const validation = resendConfirmationSchema.safeParse(req.body);

      if (!validation.success) {
        logger.security('Trial resend confirmation validation failed', {
          ip: ipAddress,
        });
        throw new AppError('E-mail inválido', 422, 'VALIDATION_ERROR');
      }

      await TrialService.resendConfirmation(validation.data.email);

      // Não logamos email por segurança (evitar enumeração)
      logger.security('Trial resend confirmation sent', {
        ip: ipAddress,
      });

      res.json({
        success: true,
        message: 'Link de confirmação enviado. Verifique sua caixa de entrada.',
      });
    } catch (error) {
      next(error);
    }
  }
}

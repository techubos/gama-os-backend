import { Request, Response, NextFunction } from 'express';
import { TrialService } from './trial.service.js';
import { createTrialSchema, resendConfirmationSchema } from './trial.schemas.js';
import { AppError } from '../../utils/errors.js';

export class TrialController {
  /**
   * POST /api/trial/register
   * Criação de trial — pública, com rate limiting via publicLimiter.
   */
  static async register(req: Request, res: Response, next: NextFunction) {
    try {
      const validation = createTrialSchema.safeParse(req.body);

      if (!validation.success) {
        const errors = validation.error.flatten().fieldErrors;
        throw new AppError(
          Object.entries(errors)
            .map(([field, msgs]) => `${field}: ${(msgs as string[]).join(', ')}`)
            .join('; '),
          422,
          'VALIDATION_ERROR'
        );
      }

      const ipAddress =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
        req.ip ||
        req.socket.remoteAddress;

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

      const result = await TrialService.createTrial({
        ...validation.data,
        ipAddress,
        userAgent,
        utmSource,
        utmMedium,
        utmCampaign,
        utmContent,
      });

      res.status(201).json({
        success: true,
        message: 'Conta criada. Confirme seu e-mail para continuar.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/trial/confirm/:token
   * Confirmação de e-mail via token.
   */
  static async confirm(req: Request, res: Response, next: NextFunction) {
    try {
      const { token } = req.params;

      if (!token || typeof token !== 'string') {
        // Redirecionar para página de erro em vez de retornar JSON
        return res.redirect('/cadastro/confirmar-email?error=invalid_token');
      }

      const result = await TrialService.confirmEmail(token);

      // Sucesso — redirecionar para onboarding
      return res.redirect('/onboarding');
    } catch (error) {
      // Redirecionar para página de erro com mensagem apropriada
      const errorMessage = error instanceof AppError ? error.message : 'token_invalido';
      return res.redirect(`/cadastro/confirmar-email?error=${encodeURIComponent(errorMessage)}`);
    }
  }

  /**
   * POST /api/trial/resend-confirmation
   * Reenvia e-mail de confirmação.
   */
  static async resendConfirmation(req: Request, res: Response, next: NextFunction) {
    try {
      const validation = resendConfirmationSchema.safeParse(req.body);

      if (!validation.success) {
        throw new AppError('E-mail inválido', 422, 'VALIDATION_ERROR');
      }

      await TrialService.resendConfirmation(validation.data.email);

      res.json({
        success: true,
        message: 'Link de confirmação enviado. Verifique sua caixa de entrada.',
      });
    } catch (error) {
      next(error);
    }
  }
}

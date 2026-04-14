import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { AuthenticatedRequest } from '../types/index.js';
import { TrialStatus } from '../types/trial.js';
import { logger } from '../config/logger.js';

/**
 * Paths that are allowed even with PENDING/EXPIRED/CANCELLED status.
 */
const ALLOWED_PATHS = [
  '/api/trial/',           // Trial endpoints themselves
  '/api/auth/',            // Auth endpoints (when mounted at /api)
  '/auth/',                // Auth endpoints (when path is /auth/*)
  '/api/public/',          // Public endpoints
  '/onboarding',           // Onboarding page
  '/cadastro',             // Cadastro pages
  '/planos',               // Plans page
  '/api/webhooks/',        // Webhooks
  '/health',               // Health check (after /api prefix strip)
  '/system/health',         // System health check
  '/system/metrics',       // Metrics
];

function isAllowedPath(path: string): boolean {
  return ALLOWED_PATHS.some((allowed) => path.startsWith(allowed));
}

export async function trialGuard(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Skip allowed paths FIRST - these don't require authentication
  if (isAllowedPath(req.path)) {
    return next();
  }

  // For all other paths, require authentication
  const authReq = req as AuthenticatedRequest;
  if (!authReq.user || !authReq.user.storeId) {
    res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Autenticação necessária.',
      },
    });
    return;
  }

  try {
    const store = await prisma.store.findUnique({
      where: { id: authReq.storeId },
      select: { trialStatus: true, trialEndsAt: true },
    });

    // CRITICAL: If store doesn't exist, BLOCK access instead of allowing
    if (!store) {
      logger.warn('[TrialGuard] Store not found, blocking access', { storeId: authReq.storeId });
      res.status(403).json({
        success: false,
        error: {
          code: 'STORE_NOT_FOUND',
          message: 'Loja não encontrada. Acesso negado.',
        },
      });
      return;
    }

    // Verificar expiração por data (camada extra de segurança)
    const now = new Date();
    const isExpiredByDate = store.trialEndsAt && store.trialEndsAt < now;

    switch (store.trialStatus) {
      case TrialStatus.PENDING:
        res.status(403).json({
          success: false,
          error: {
            code: 'EMAIL_NOT_CONFIRMED',
            message: 'Confirme seu e-mail para acessar o sistema.',
          },
        });
        return;

      case TrialStatus.EXPIRED:
      case TrialStatus.CANCELLED:
        res.status(403).json({
          success: false,
          error: {
            code: store.trialStatus === TrialStatus.EXPIRED ? 'TRIAL_EXPIRED' : 'ACCOUNT_CANCELLED',
            message: store.trialStatus === TrialStatus.EXPIRED
              ? 'Seu período de teste encerrou.'
              : 'Conta cancelada.',
          },
        });
        return;

      case TrialStatus.ACTIVE:
        // Se ACTIVE mas a data já passou, expirar agora
        if (isExpiredByDate) {
          // Atualiza no banco (fire-and-forget, não bloqueia resposta)
          prisma.store.update({
            where: { id: authReq.storeId },
            data: { trialStatus: TrialStatus.EXPIRED },
          }).catch(() => {});

          res.status(403).json({
            success: false,
            error: {
              code: 'TRIAL_EXPIRED',
              message: 'Seu período de teste encerrou.',
            },
          });
          return;
        }
        return next();

      case TrialStatus.CONVERTED:
        return next();
    }
  } catch (error) {
    // ⚠️ FAIL-OPEN: Se DB falhar, permitir request através (disponibilidade > segurança estrita)
    // Comentário intencional: bloqueios de trial são verificação secundária de segurança
    // O sistema de auth já validou o JWT - se DB cair, não bloqueamos o usuário validado
    // Isso evita outage total quando o DB está sobrecarregado
    logger.error('[TrialGuard] Erro ao verificar status do trial - fail-open intencional', {
      error: error instanceof Error ? error.message : 'Unknown error',
      storeId: authReq.storeId
    });
    next(); // Allow through
  }
}

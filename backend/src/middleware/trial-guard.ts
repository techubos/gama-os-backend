import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database.js';
import { AuthenticatedRequest } from '../types/index.js';
import { TrialStatus } from '../types/trial.js';

/**
 * Paths that are allowed even with PENDING/EXPIRED/CANCELLED status.
 */
const ALLOWED_PATHS = [
  '/api/trial/',           // Trial endpoints themselves
  '/api/auth/',            // Auth endpoints
  '/api/public/',          // Public endpoints
  '/onboarding',           // Onboarding page
  '/cadastro',             // Cadastro pages
  '/planos',               // Plans page
  '/api/webhooks/',        // Webhooks
];

function isAllowedPath(path: string): boolean {
  return ALLOWED_PATHS.some((allowed) => path.startsWith(allowed));
}

export async function trialGuard(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Skip if no authenticated user
  const authReq = req as AuthenticatedRequest;
  if (!authReq.user || !authReq.storeId) {
    return next();
  }

  // Skip allowed paths
  if (isAllowedPath(req.path)) {
    return next();
  }

  try {
    const store = await prisma.store.findUnique({
      where: { id: authReq.storeId },
      select: { trialStatus: true },
    });

    if (!store) {
      return next();
    }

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
        res.status(403).json({
          success: false,
          error: {
            code: 'TRIAL_EXPIRED',
            message: 'Seu período de teste encerrou.',
          },
        });
        return;

      case TrialStatus.CANCELLED:
        res.status(403).json({
          success: false,
          error: {
            code: 'ACCOUNT_CANCELLED',
            message: 'Conta cancelada.',
          },
        });
        return;

      case TrialStatus.ACTIVE:
      case TrialStatus.CONVERTED:
        return next();
    }
  } catch (error) {
    next();
  }
}
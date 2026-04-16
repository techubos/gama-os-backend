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
  '/api/health',           // Health check with /api prefix
  '/system/health',         // System health check
  '/system/metrics',       // Metrics
];

function isAllowedPath(req: Request): boolean {
  const pathOnly = (req.path || '').split('?')[0];
  const fullPath = ((req.baseUrl || '') + pathOnly).split('?')[0];

  return ALLOWED_PATHS.some((allowed) => {
    // Paths registered at /api/* or /system/* level
    if (allowed.startsWith('/api/') || allowed.startsWith('/system/')) {
      // Check full path (baseUrl+path) — handles nested mounts like /api/system/*
      if (fullPath.startsWith(allowed)) return true;
      // Also check pathOnly suffix when baseUrl was stripped (e.g. /system/health in fullPath /api/system/health)
      if (pathOnly.startsWith(allowed)) return true;
    }
    // Plain paths like /health, /onboarding — check path without baseUrl
    if (pathOnly.startsWith(allowed)) return true;
    return false;
  });
}

export async function trialGuard(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Skip allowed paths FIRST - these don't require authentication
  if (isAllowedPath(req)) {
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

    // CRÍTICO FIX: Sync enum com data real — se trialEndsAt passou mas enum não foi atualizado, expirar
    // Inclui PENDING (email não confirmado + trial expirou), ACTIVE e CONVERTED
    if (isExpiredByDate && (store.trialStatus === TrialStatus.PENDING || store.trialStatus === TrialStatus.ACTIVE || store.trialStatus === TrialStatus.CONVERTED)) {
      await prisma.store.update({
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

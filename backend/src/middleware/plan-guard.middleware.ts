import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors.js';
import { PlanFeatureService } from '../modules/subscription/services/feature.service';
import { UPGRADE_MESSAGES } from '../modules/subscription/features/upgrade-messages.const';
import { PlanType } from '../modules/subscription/enums/plan-type.enum';
import { FeatureKey } from '../modules/subscription/features/plan-features.const';

/**
 * Middleware para verificar feature específica do plano
 * Uso: requireFeature('FUNCIONARIOS')
 */
export function requireFeature(feature: FeatureKey) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const store = (req as any).store;

    if (!store) {
      throw new AppError('Store não encontrada', 401, 'STORE_NOT_FOUND');
    }

    const planType = store.planType as PlanType;

    if (!PlanFeatureService.hasFeature(planType, feature)) {
      const msg = UPGRADE_MESSAGES[feature];

      throw new AppError(
        msg?.message || 'Recurso não disponível no seu plano',
        403,
        'PLAN_FEATURE_NOT_INCLUDED'
      );
    }

    next();
  };
}

/**
 * Middleware para verificar limite de usuários
 */
export function requireUserLimit(req: Request, _res: Response, next: NextFunction) {
  const store = (req as any).store;

  if (!store) {
    throw new AppError('Store não encontrada', 401, 'STORE_NOT_FOUND');
  }

  const planType = store.planType as PlanType;
  const currentUserCount = store._count?.users || 0;
  const limits = PlanFeatureService.getLimits(planType);

  if (currentUserCount >= limits.maxUsers) {
    const requiredPlan = planType === PlanType.ESSENCIAL ? 'Escala' : 'Império';
    throw new AppError(
      `Limite de ${limits.maxUsers} usuário(s) atingido. Faça upgrade para ${requiredPlan} para continuar.`,
      403,
      'USER_LIMIT_REACHED'
    );
  }

  next();
}

/**
 * Middleware para verificar limite de lojas
 */
export function requireStoreLimit(req: Request, _res: Response, next: NextFunction) {
  const store = (req as any).store;

  if (!store) {
    throw new AppError('Store não encontrada', 401, 'STORE_NOT_FOUND');
  }

  const planType = store.planType as PlanType;
  const currentStoreCount = store._count?.stores || 0;
  const limits = PlanFeatureService.getLimits(planType);

  if (currentStoreCount >= limits.maxStores) {
    throw new AppError(
      `Limite de ${limits.maxStores} loja(s) atingido. Faça upgrade para Império para continuar.`,
      403,
      'STORE_LIMIT_REACHED'
    );
  }

  next();
}

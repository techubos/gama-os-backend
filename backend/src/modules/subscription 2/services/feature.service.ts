import { PlanType } from '../enums/plan-type.enum';
import { FEATURE_ACCESS, PLAN_LIMITS, FeatureKey } from '../features/plan-features.const';

export class PlanFeatureService {
  /**
   * Verifica se o plano atual tem acesso a uma feature
   */
  static hasFeature(planType: PlanType, feature: FeatureKey): boolean {
    const allowedPlans = FEATURE_ACCESS[feature] as readonly string[];
    return allowedPlans.includes(planType);
  }

  /**
   * Verifica se o plano atual excedeu limite de usuarios
   */
  static validateUserLimit(planType: PlanType, currentUserCount: number): boolean {
    const limits = PLAN_LIMITS[planType as keyof typeof PLAN_LIMITS];
    return currentUserCount < limits.maxUsers;
  }

  /**
   * Verifica se o plano atual excedeu limite de lojas
   */
  static validateStoreLimit(planType: PlanType, currentStoreCount: number): boolean {
    const limits = PLAN_LIMITS[planType as keyof typeof PLAN_LIMITS];
    return currentStoreCount < limits.maxStores;
  }

  /**
   * Retorna plano mínimo necessário para uma feature
   */
  static getMinimumPlan(feature: FeatureKey): PlanType {
    const allowedPlans = FEATURE_ACCESS[feature] as readonly string[];
    if (allowedPlans.includes('ESSENCIAL')) return PlanType.ESSENCIAL;
    if (allowedPlans.includes('ESCALA')) return PlanType.ESCALA;
    return PlanType.IMPERIO;
  }

  /**
   * Retorna todas as features disponíveis para um plano
   */
  static getAvailableFeatures(planType: PlanType): FeatureKey[] {
    return Object.keys(FEATURE_ACCESS).filter((key) =>
      PlanFeatureService.hasFeature(planType, key as FeatureKey)
    ) as FeatureKey[];
  }

  /**
   * Retorna limites do plano
   */
  static getLimits(planType: PlanType): { maxUsers: number; maxStores: number } {
    const limits = PLAN_LIMITS[planType as keyof typeof PLAN_LIMITS];
    return {
      maxUsers: limits.maxUsers,
      maxStores: limits.maxStores,
    };
  }
}

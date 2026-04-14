import { Request, Response } from 'express';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { PlanFeatureService } from './services/feature.service.js';
import { PlanType } from './enums/plan-type.enum.js';
import { FEATURE_ACCESS, FeatureKey } from './features/plan-features.const.js';
import { AsaasService } from '../../services/asaas.service.js';
import { PLANS } from '../../config/plans.js';

const PLAN_ORDER = ['ESSENCIAL', 'ESCALA', 'IMPERIO'];

export const SubscriptionController = {
  /**
   * GET /api/subscription/my-plan
   * Retorna informações completas do plano do store logado
   */
  async getMyPlan(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;
      const store = await prisma.store.findUnique({
        where: { id: storeId },
        select: { planType: true, trialStatus: true, trialEndsAt: true, _count: { select: { users: true } } }
      });
      if (!store) {
        res.status(404).json({ error: 'Loja não encontrada' });
        return;
      }
      const planType = store.planType as PlanType;

      const features = PlanFeatureService.getAvailableFeatures(planType);
      const limits = PlanFeatureService.getLimits(planType);

      // Buscar subscription ativa no banco
      const subscription = await prisma.subscription.findUnique({
        where: { storeId: store.id },
        include: {
          payments: {
            orderBy: { createdAt: 'desc' },
            take: 10,
          },
        },
      });

      // Contar usuários atuais
      const userCount = store._count?.users || 0;

      // Calcular dias restantes de trial
      let daysRemaining = 0;
      let trialEndsAt = null;

      if (store.trialStatus === 'ACTIVE' && store.trialEndsAt) {
        const trialEnd = new Date(store.trialEndsAt);
        const now = new Date();
        daysRemaining = Math.max(0, Math.ceil((trialEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
        trialEndsAt = store.trialEndsAt;
      }

      // Determinar status da subscription
      let status = 'ACTIVE';
      if (subscription?.status === 'CANCELLED') {
        status = 'CANCELLED';
      } else if (subscription?.status === 'OVERDUE') {
        status = 'OVERDUE';
      } else if (store.trialStatus === 'ACTIVE') {
        status = 'TRIAL';
      }

      // Formatar valor
      const amount = subscription?.amount || PLANS[planType].monthly;
      const amountFormatted = new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(amount / 100);

      // Billing cycle
      const billingCycle = subscription?.billingCycle || 'MONTHLY';

      // Próxima cobrança
      let nextBillingDate = subscription?.nextBillingDate;
      if (!nextBillingDate && status === 'ACTIVE') {
        nextBillingDate = new Date();
        nextBillingDate.setMonth(nextBillingDate.getMonth() + 1);
      }

      // Features como labels legíveis
      const FEATURE_LABELS: Record<string, string> = {
        OS: 'Ordens de Serviço',
        PDV_BASIC: 'PDV Básico',
        FINANCE_BASIC: 'Financeiro Básico',
        STOCK: 'Controle de Estoque',
        CLIENTS: 'Cadastro de Clientes',
      };

      const featureLabels = features
        .slice(0, 6)
        .map((f) => FEATURE_LABELS[f] || f);

      res.json({
        data: {
          planType,
          planName: PLANS[planType].name,
          status,
          trialEndsAt,
          daysRemaining,
          billingCycle,
          nextBillingDate,
          amount,
          amountFormatted,
          features: featureLabels,
          limits: {
            maxUsers: limits.maxUsers,
            maxStores: limits.maxStores,
            usersUsed: userCount,
          },
          subscriptionId: subscription?.id || null,
          asaasCustomerId: subscription?.asaasCustomerId || null,
        },
      });
    } catch (error: any) {
      logger.error('[Subscription] Erro ao buscar meu plano', error);
      res.status(500).json({
        error: error.message,
      });
    }
  },

  /**
   * GET /api/subscription/plan
   * Retorna informações do plano atual
   */
  async getPlanInfo(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;
      const store = await prisma.store.findUnique({
        where: { id: storeId },
        select: { planType: true }
      });
      if (!store) {
        res.status(404).json({ error: 'Loja não encontrada' });
        return;
      }
      const planType = store.planType as PlanType;

      const features = PlanFeatureService.getAvailableFeatures(planType);
      const limits = PlanFeatureService.getLimits(planType);

      // Features bloqueadas (disponíveis em planos superiores)
      const allFeatureKeys = Object.keys(FEATURE_ACCESS) as FeatureKey[];
      const blockedFeatures = allFeatureKeys.filter(
        (f) => !features.includes(f)
      );

      // Buscar subscription ativa no banco
      const subscription = await prisma.subscription.findUnique({
        where: { storeId: store.id },
      });

      res.json({
        success: true,
        data: {
          planType,
          limits,
          features,
          blockedFeatures,
          subscription: subscription ? {
            status: subscription.status,
            billingCycle: subscription.billingCycle,
            nextBillingDate: subscription.nextBillingDate,
            amount: subscription.amount,
          } : null,
        },
      });
    } catch (error: any) {
      logger.error('[Subscription] Erro ao buscar info do plano', error);
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  },

  /**
   * GET /api/subscription/limits
   * Retorna limites do plano e uso atual
   */
  async getLimits(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;
      const store = await prisma.store.findUnique({
        where: { id: storeId },
        select: { planType: true, _count: { select: { users: true } } }
      });
      if (!store) {
        res.status(404).json({ error: 'Loja não encontrada' });
        return;
      }
      const planType = store.planType as PlanType;
      const limits = PlanFeatureService.getLimits(planType);
      const currentUsers = store._count?.users || 0;
      const currentStores = 0;

      res.json({
        success: true,
        data: {
          maxUsers: limits.maxUsers,
          maxStores: limits.maxStores,
          currentUsers,
          currentStores,
          userAvailable: Math.max(0, limits.maxUsers - currentUsers),
          storeAvailable: Math.max(0, limits.maxStores - currentStores),
        },
      });
    } catch (error: any) {
      logger.error('[Subscription] Erro ao buscar limites', error);
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  },

  /**
   * POST /api/subscription/upgrade
   * Cria subscription no Asaas e ativa novo plano
   */
  async upgradePlan(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;
      const store = await prisma.store.findUnique({
        where: { id: storeId },
        select: { id: true, name: true, cnpj: true, users: { select: { email: true }, take: 1 } }
      });
      if (!store) {
        res.status(404).json({ success: false, error: 'Loja não encontrada' });
        return;
      }
      const { planType, billingCycle = 'MONTHLY', couponId, affiliateId } = req.body;

      // Validar plano
      if (!planType || !['ESSENCIAL', 'ESCALA', 'IMPERIO'].includes(planType)) {
        res.status(400).json({
          success: false,
          error: 'Plano inválido. Use: ESSENCIAL, ESCALA ou IMPERIO',
        });
        return;
      }

      // Validar ciclo de cobrança
      if (!['MONTHLY', 'YEARLY'].includes(billingCycle)) {
        res.status(400).json({
          success: false,
          error: 'Ciclo de cobrança inválido. Use: MONTHLY ou YEARLY',
        });
        return;
      }

      logger.info('[Subscription] Iniciando upgrade', {
        storeId: store.id,
        planType,
        billingCycle,
      });

      // Buscar ou criar customer no Asaas
      let subscription = await prisma.subscription.findUnique({
        where: { storeId: store.id },
      });

      let asaasCustomerId = subscription?.asaasCustomerId;

      if (!asaasCustomerId) {
        // Criar cliente no Asaas
        const customer = await AsaasService.createCustomer({
          name: store.name,
          email: store.users?.[0]?.email || `store-${store.id}@gamaos.com`,
          cpfCnpj: store.cnpj || '00000000000000', // CNPJ placeholder
        });
        asaasCustomerId = customer.id;
      }

      // Criar subscription no Asaas
      const asaasSubscription = await AsaasService.createSubscription({
        customerId: asaasCustomerId,
        planType,
        billingCycle,
      });

      // Calcular valor
      const plan = PLANS[planType as keyof typeof PLANS];
      const amount = billingCycle === 'YEARLY' ? plan.yearly : plan.monthly;

      // Calcular próxima data de vencimento (usando UTC para evitar overflow de mês)
      const now = new Date();
      const nextBillingDate = new Date(Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth() + 1,
        1, 0, 0, 0, 0
      ));

      // Criar ou atualizar subscription no banco
      if (subscription) {
        subscription = await prisma.subscription.update({
          where: { storeId: store.id },
          data: {
            asaasCustomerId,
            asaasSubscriptionId: asaasSubscription.id,
            planType: planType as PlanType,
            billingCycle: billingCycle as 'MONTHLY' | 'YEARLY',
            status: 'ACTIVE',
            amount,
            nextBillingDate,
            couponId,
            affiliateId,
          },
        });
      } else {
        subscription = await prisma.subscription.create({
          data: {
            storeId: store.id,
            asaasCustomerId,
            asaasSubscriptionId: asaasSubscription.id,
            planType: planType as PlanType,
            billingCycle: billingCycle as 'MONTHLY' | 'YEARLY',
            status: 'ACTIVE',
            amount,
            nextBillingDate,
            couponId,
            affiliateId,
          },
        });
      }

      // Atualizar plano na store
      await prisma.store.update({
        where: { id: store.id },
        data: {
          planType: planType as PlanType,
          maxUsers: plan.maxUsers,
          maxStores: plan.maxStores,
          trialStatus: 'CONVERTED', // SECURITY: Mark trial as converted for accurate metrics
        },
      });

      logger.info('[Subscription] Upgrade realizado com sucesso', {
        storeId: store.id,
        subscriptionId: subscription.id,
        asaasSubscriptionId: asaasSubscription.id,
      });

      res.json({
        success: true,
        data: {
          subscription: {
            id: subscription.id,
            planType: subscription.planType,
            billingCycle: subscription.billingCycle,
            status: subscription.status,
            amount: subscription.amount,
            nextBillingDate: subscription.nextBillingDate,
          },
          asaasSubscriptionId: asaasSubscription.id,
        },
      });
    } catch (error: any) {
      logger.error('[Subscription] Erro ao fazer upgrade', error);
      res.status(error.statusCode || 500).json({
        success: false,
        error: error.message,
        code: error.code,
      });
    }
  },

  /**
   * POST /api/subscription/cancel
   * Cancela subscription no Asaas
   */
  async cancelSubscription(req: Request, res: Response) {
    try {
      const storeId = (req as any).storeId;

      logger.info('[Subscription] Cancelando assinatura', { storeId });

      // Buscar subscription
      const subscription = await prisma.subscription.findUnique({
        where: { storeId },
      });

      if (!subscription) {
        res.status(404).json({
          success: false,
          error: 'Assinatura não encontrada',
        });
        return;
      }

      if (subscription.status === 'CANCELLED') {
        res.status(400).json({
          success: false,
          error: 'Assinatura já está cancelada',
        });
        return;
      }

      // Cancelar no Asaas se tiver ID
      if (subscription.asaasSubscriptionId) {
        try {
          await AsaasService.cancelSubscription(subscription.asaasSubscriptionId);
        } catch (asaasError: any) {
          // Log error mas não bloquear - pode já ter sido cancelado no Asaas
          logger.warn('[Subscription] Erro ao cancelar no Asaas (pode já estar cancelado)', {
            error: asaasError.message,
          });
        }
      }

      // Atualizar subscription no banco
      const updatedSubscription = await prisma.subscription.update({
        where: { storeId },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
        },
      });

      // Não fazer downgrade do plano automaticamente -
      //有料 de graça seria problemático

      logger.info('[Subscription] Assinatura cancelada com sucesso', {
        storeId,
        subscriptionId: subscription.id,
      });

      res.json({
        success: true,
        data: {
          subscription: {
            id: updatedSubscription.id,
            status: updatedSubscription.status,
            cancelledAt: updatedSubscription.cancelledAt,
          },
        },
      });
    } catch (error: any) {
      logger.error('[Subscription] Erro ao cancelar assinatura', error);
      res.status(error.statusCode || 500).json({
        success: false,
        error: error.message,
      });
    }
  },
};

import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import crypto from 'crypto';

const ASAAS_API_URL = env.NODE_ENV === 'production'
  ? 'https://www.asaas.com/api/v3'
  : 'https://sandbox.asaas.com/api/v3';

export interface AsaasCustomer {
  id: string;
  name: string;
  email: string;
  cpfCnpj: string;
}

export interface AsaasSubscription {
  id: string;
  customer: string;
  billingType: string;
  value: number;
  cycle: string;
  nextDueDate: string;
  status: string;
}

export interface AsaasCustomerCreateData {
  name: string;
  email: string;
  cpfCnpj: string;
}

export interface AsaasSubscriptionCreateData {
  customerId: string;
  planType: string;
  billingCycle: string;
}

interface AsaasApiError {
  errors?: Array<{ description?: string }>;
}

export class AppError extends Error {
  constructor(
    message: string,
    public statusCode: number = 500,
    public code?: string
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class AsaasService {
  private static getHeaders() {
    const apiKey = env.ASAAS_API_KEY;
    if (!apiKey) {
      throw new AppError('ASAAS_API_KEY não configurado', 500, 'ASAAS_NOT_CONFIGURED');
    }
    return {
      'Content-Type': 'application/json',
      'access_token': apiKey,
    };
  }

  /**
   * Cria um cliente no Asaas
   */
  static async createCustomer(data: AsaasCustomerCreateData): Promise<AsaasCustomer> {
    logger.info('[Asaas] Criando cliente', { email: data.email });

    try {
      const response = await fetch(`${ASAAS_API_URL}/customers`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          name: data.name,
          email: data.email,
          cpfCnpj: data.cpfCnpj,
        }),
      });

      const result = await response.json() as AsaasCustomer | AsaasApiError;

      if (!response.ok) {
        const errorResult = result as AsaasApiError;
        logger.error('[Asaas] Erro ao criar cliente', { status: response.status, body: result });
        throw new AppError(
          errorResult.errors?.[0]?.description || 'Erro ao criar cliente no Asaas',
          response.status,
          'ASAAS_CUSTOMER_ERROR'
        );
      }

      logger.info('[Asaas] Cliente criado com sucesso', { customerId: (result as AsaasCustomer).id });
      return result as AsaasCustomer;
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      logger.error('[Asaas] Erro inesperado ao criar cliente', error);
      throw new AppError('Erro inesperado ao criar cliente', 500, 'ASAAS_UNEXPECTED_ERROR');
    }
  }

  /**
   * Cria uma assinatura (subscription) no Asaas
   */
  static async createSubscription(data: AsaasSubscriptionCreateData): Promise<AsaasSubscription> {
    logger.info('[Asaas] Criando subscription', {
      customerId: data.customerId,
      planType: data.planType,
      billingCycle: data.billingCycle,
    });

    // Import PLANS dynamically to avoid circular dependencies
    const { PLANS } = await import('../config/plans.js');
    const planKey = data.planType as keyof typeof PLANS;
    const plan = PLANS[planKey];

    if (!plan) {
      throw new AppError(`Plano não encontrado: ${data.planType}`, 400, 'INVALID_PLAN');
    }

    const amount = data.billingCycle === 'YEARLY' ? plan.yearly : plan.monthly;
    const cycle = data.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';

    try {
      const response = await fetch(`${ASAAS_API_URL}/subscriptions`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({
          customer: data.customerId,
          billingType: 'CREDIT_CARD',
          value: amount / 100, // Asaas uses reais, not cents
          cycle: cycle,
          description: `Plano ${plan.name} - GAMA OS`,
        }),
      });

      const result = await response.json() as AsaasSubscription | AsaasApiError;

      if (!response.ok) {
        const errorResult = result as AsaasApiError;
        logger.error('[Asaas] Erro ao criar subscription', { status: response.status, body: result });
        throw new AppError(
          errorResult.errors?.[0]?.description || 'Erro ao criar assinatura no Asaas',
          response.status,
          'ASAAS_SUBSCRIPTION_ERROR'
        );
      }

      logger.info('[Asaas] Subscription criada com sucesso', { subscriptionId: (result as AsaasSubscription).id });
      return result as AsaasSubscription;
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      logger.error('[Asaas] Erro inesperado ao criar subscription', error);
      throw new AppError('Erro inesperado ao criar assinatura', 500, 'ASAAS_UNEXPECTED_ERROR');
    }
  }

  /**
   * Cancela uma assinatura no Asaas
   */
  static async cancelSubscription(subscriptionId: string): Promise<void> {
    logger.info('[Asaas] Cancelando subscription', { subscriptionId });

    try {
      const response = await fetch(`${ASAAS_API_URL}/subscriptions/${subscriptionId}`, {
        method: 'DELETE',
        headers: this.getHeaders(),
      });

      const result = await response.json() as AsaasApiError;

      if (!response.ok) {
        logger.error('[Asaas] Erro ao cancelar subscription', { status: response.status, body: result });
        throw new AppError(
          result.errors?.[0]?.description || 'Erro ao cancelar assinatura no Asaas',
          response.status,
          'ASAAS_CANCEL_ERROR'
        );
      }

      logger.info('[Asaas] Subscription cancelada com sucesso', { subscriptionId });
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      logger.error('[Asaas] Erro inesperado ao cancelar subscription', error);
      throw new AppError('Erro inesperado ao cancelar assinatura', 500, 'ASAAS_UNEXPECTED_ERROR');
    }
  }

  /**
   * Obtém detalhes de uma assinatura
   */
  static async getSubscription(subscriptionId: string): Promise<AsaasSubscription> {
    logger.info('[Asaas] Buscando subscription', { subscriptionId });

    try {
      const response = await fetch(`${ASAAS_API_URL}/subscriptions/${subscriptionId}`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      const result = await response.json() as AsaasSubscription | AsaasApiError;

      if (!response.ok) {
        const errorResult = result as AsaasApiError;
        logger.error('[Asaas] Erro ao buscar subscription', { status: response.status, body: result });
        throw new AppError(
          errorResult.errors?.[0]?.description || 'Erro ao buscar assinatura no Asaas',
          response.status,
          'ASAAS_FETCH_ERROR'
        );
      }

      return result as AsaasSubscription;
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      logger.error('[Asaas] Erro inesperado ao buscar subscription', error);
      throw new AppError('Erro inesperado ao buscar assinatura', 500, 'ASAAS_UNEXPECTED_ERROR');
    }
  }

  /**
   * Obtém detalhes de um cliente
   */
  static async getCustomer(customerId: string): Promise<AsaasCustomer> {
    logger.info('[Asaas] Buscando customer', { customerId });

    try {
      const response = await fetch(`${ASAAS_API_URL}/customers/${customerId}`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      const result = await response.json() as AsaasCustomer | AsaasApiError;

      if (!response.ok) {
        const errorResult = result as AsaasApiError;
        logger.error('[Asaas] Erro ao buscar customer', { status: response.status, body: result });
        throw new AppError(
          errorResult.errors?.[0]?.description || 'Erro ao buscar cliente no Asaas',
          response.status,
          'ASAAS_FETCH_ERROR'
        );
      }

      return result as AsaasCustomer;
    } catch (error: any) {
      if (error instanceof AppError) throw error;
      logger.error('[Asaas] Erro inesperado ao buscar customer', error);
      throw new AppError('Erro inesperado ao buscar cliente', 500, 'ASAAS_UNEXPECTED_ERROR');
    }
  }

  /**
   * Valida signature do webhook Asaas usando HMAC-SHA256
   * Asaas envia: vv1={hmac_sha256_of_payload}
   */
  static validateWebhookSignature(
    payload: string,
    signature: string,
    webhookToken: string
  ): boolean {
    if (!signature || !webhookToken) {
      logger.warn('[Asaas] Webhook validation failed: missing signature or token');
      return false;
    }

    try {
      // Asaas sends signature in format: vv1=xxxxx
      const signatureValue = signature.replace('vv1=', '');
      if (!signatureValue) {
        logger.warn('[Asaas] Webhook validation failed: empty signature value');
        return false;
      }

      // Compute HMAC-SHA256 of payload using webhook token as secret
      const computedSignature = crypto
        .createHmac('sha256', webhookToken)
        .update(payload, 'utf8')
        .digest('hex');

      // Use timing-safe comparison to prevent timing attacks
      const signatureBuffer = Buffer.from(signatureValue, 'hex');
      const computedBuffer = Buffer.from(computedSignature, 'hex');

      if (signatureBuffer.length !== computedBuffer.length) {
        logger.warn('[Asaas] Webhook validation failed: signature length mismatch');
        return false;
      }

      const isValid = crypto.timingSafeEqual(signatureBuffer, computedBuffer);

      if (!isValid) {
        logger.warn('[Asaas] Webhook validation failed: signature mismatch', {
          receivedLength: signatureBuffer.length,
          expectedLength: computedBuffer.length,
        });
      }

      return isValid;
    } catch (error) {
      logger.error('[Asaas] Webhook validation error', error);
      return false;
    }
  }
}

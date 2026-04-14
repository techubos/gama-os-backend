import { Request, Response } from 'express';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { env } from '../../config/env.js';
import { AsaasService } from '../../services/asaas.service.js';

type AsaasEvent =
  | 'PAYMENT_RECEIVED'
  | 'PAYMENT_OVERDUE'
  | 'SUBSCRIPTION_INACTIVATED'
  | 'SUBSCRIPTION_CANCELLED';

interface AsaasWebhookPayload {
  event: AsaasEvent;
  payment?: {
    id: string;
    customer: string;
    subscription: string;
    value: number;
    netValue: number;
    billingType: string;
    status: string;
    dueDate: string;
    paymentDate: string;
    invoiceUrl: string;
  };
  subscription?: {
    id: string;
    customer: string;
    value: number;
    cycle: string;
    status: string;
  };
}

export class WebhookController {
  /**
   * POST /api/webhooks/asaas
   * Processa webhooks do Asaas
   */
  static async handleAsaasWebhook(req: Request, res: Response) {
    const signature = req.headers['asaas_signature'] as string;
    const webhookToken = env.ASAAS_WEBHOOK_TOKEN;

    // Obter raw body para validação de signature
    // O middleware express.raw() coloca o body como Buffer
    const rawBody = req.body instanceof Buffer
      ? req.body.toString('utf8')
      : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body);

    // Validar signature do webhook usando HMAC-SHA256
    // CRITICAL: Webhook token MUST be configured - reject if missing
    if (!webhookToken) {
      logger.error('[Webhook] CRITICAL: ASAAS_WEBHOOK_TOKEN not configured - REJECTING webhook');
      res.status(500).json({ success: false, error: 'Webhook not configured' });
      return;
    }

    if (!signature) {
      logger.warn('[Webhook] No signature provided - rejecting webhook');
      res.status(401).json({ success: false, error: 'Missing signature' });
      return;
    }

    const isValid = AsaasService.validateWebhookSignature(rawBody, signature, webhookToken);
    if (!isValid) {
      logger.warn('[Webhook] Signature validation FAILED - rejecting webhook', {
        ip: req.ip,
        signaturePrefix: signature.substring(0, 10),
      });
      res.status(401).json({ success: false, error: 'Invalid signature' });
      return;
    }
    logger.debug('[Webhook] Signature validation passed');

    let payload: AsaasWebhookPayload;
    try {
      payload = JSON.parse(rawBody);
    } catch (parseError) {
      logger.error('[Webhook] Failed to parse webhook payload', parseError);
      res.status(400).json({ success: false, error: 'Invalid JSON payload' });
      return;
    }

    logger.info('[Webhook] Recebido evento Asaas', {
      event: payload.event,
      paymentId: payload.payment?.id,
      subscriptionId: payload.subscription?.id,
    });

    try {
      switch (payload.event) {
        case 'PAYMENT_RECEIVED':
          await this.handlePaymentReceived(payload);
          break;

        case 'PAYMENT_OVERDUE':
          await this.handlePaymentOverdue(payload);
          break;

        case 'SUBSCRIPTION_INACTIVATED':
        case 'SUBSCRIPTION_CANCELLED':
          await this.handleSubscriptionCancelled(payload);
          break;

        default:
          logger.warn('[Webhook] Evento não tratado', { event: payload.event });
      }

      // Sempre retornar 200 para não reciever webhook
      res.status(200).json({ success: true, received: true });
    } catch (error: any) {
      logger.error('[Webhook] Erro ao processar webhook', error);
      // Retornar 500 para o Asaas tentar novamente
      res.status(500).json({ success: false, error: error.message });
    }
  }

  /**
   * Processa pagamento recebido
   * PAYMENT_RECEIVED → atualizar status, registrar Payment
   * ATOMIC: Uses transaction to prevent orphaned records
   */
  private static async handlePaymentReceived(payload: AsaasWebhookPayload) {
    const { payment } = payload;

    if (!payment) {
      throw new Error('Payload inválido: payment não encontrado');
    }

    logger.info('[Webhook] Processando PAYMENT_RECEIVED', {
      paymentId: payment.id,
      subscriptionId: payment.subscription,
    });

    // Use transaction to ensure atomicity
    await prisma.$transaction(async (tx: typeof prisma) => {
      // Idempotency check - verificar se já processamos este pagamento
      const existingPayment = await tx.asaasPayment.findUnique({
        where: { asaasPaymentId: payment.id },
      });

      if (existingPayment) {
        logger.warn('[Webhook] Pagamento já processado, pulando', {
          paymentId: payment.id,
        });
        return;
      }

      // Buscar subscription pelo Asaas ID
      const subscription = await tx.subscription.findFirst({
        where: { asaasSubscriptionId: payment.subscription },
      });

      if (!subscription) {
        logger.error('[Webhook] Subscription não encontrada', {
          asaasSubscriptionId: payment.subscription,
        });
        throw new Error('Subscription não encontrada');
      }

      // Calcular próximo vencimento
      const nextBillingDate = new Date(payment.dueDate);
      nextBillingDate.setMonth(nextBillingDate.getMonth() + 1);

      // Registrar pagamento E atualizar subscription atomically
      await tx.asaasPayment.create({
        data: {
          subscriptionId: subscription.id,
          asaasPaymentId: payment.id,
          amount: Math.round(payment.value * 100), // Converter para centavos
          status: payment.status,
          paymentMethod: payment.billingType,
          paidAt: payment.paymentDate ? new Date(payment.paymentDate) : new Date(),
          invoiceUrl: payment.invoiceUrl,
        },
      });

      await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          status: 'ACTIVE',
          nextBillingDate,
        },
      });
    });

    logger.info('[Webhook] Pagamento registrado com sucesso', {
      paymentId: payment.id,
    });
  }

  /**
   * Processa pagamento inadimplente
   * PAYMENT_OVERDUE → marcar como inadimplente
   * ATOMIC: Uses transaction to prevent orphaned records
   */
  private static async handlePaymentOverdue(payload: AsaasWebhookPayload) {
    const { payment } = payload;

    if (!payment) {
      throw new Error('Payload inválido: payment não encontrado');
    }

    logger.info('[Webhook] Processando PAYMENT_OVERDUE', {
      paymentId: payment.id,
      subscriptionId: payment.subscription,
    });

    // Use transaction to ensure atomicity
    await prisma.$transaction(async (tx: typeof prisma) => {
      // Buscar subscription pelo Asaas ID
      const subscription = await tx.subscription.findFirst({
        where: { asaasSubscriptionId: payment.subscription },
      });

      if (!subscription) {
        logger.error('[Webhook] Subscription não encontrada', {
          asaasSubscriptionId: payment.subscription,
        });
        throw new Error('Subscription não encontrada');
      }

      // Idempotency check - skip if already overdue
      if (subscription.status === 'OVERDUE') {
        logger.warn('[Webhook] Subscription já está inadimplente, pulando', {
          subscriptionId: subscription.id,
        });
        return;
      }

      // Marcar como inadimplente (OVERDUE)
      await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          status: 'OVERDUE',
        },
      });

      // Registrar pagamento como overdue
      await tx.asaasPayment.create({
        data: {
          subscriptionId: subscription.id,
          asaasPaymentId: payment.id,
          amount: Math.round(payment.value * 100),
          status: 'OVERDUE',
          paymentMethod: payment.billingType,
        },
      });
    });

    logger.info('[Webhook] Assinatura marcada como inadimplente', {
      subscriptionId: payload.subscription,
    });
  }

  /**
   * Processa cancelamento de assinatura
   * SUBSCRIPTION_INACTIVATED / SUBSCRIPTION_CANCELLED → cancelar acesso
   * MID-6: Idempotency check - skip if already cancelled
   */
  private static async handleSubscriptionCancelled(payload: AsaasWebhookPayload) {
    const { subscription } = payload;

    if (!subscription) {
      throw new Error('Payload inválido: subscription não encontrado');
    }

    logger.info('[Webhook] Processando cancelamento de subscription', {
      subscriptionId: subscription.id,
    });

    // SECURITY: Entire operation in transaction to prevent race between check and update
    await prisma.$transaction(async (tx: typeof prisma) => {
      // Buscar subscription pelo Asaas ID - Asaas subscription ID is globally unique
      const dbSubscription = await tx.subscription.findFirst({
        where: { asaasSubscriptionId: subscription.id },
      });

      if (!dbSubscription) {
        logger.error('[Webhook] Subscription não encontrada', {
          asaasSubscriptionId: subscription.id,
        });
        throw new Error('Subscription não encontrada');
      }

      // MID-6: Idempotency check - skip if already cancelled
      if (dbSubscription.status === 'CANCELLED') {
        logger.warn('[Webhook] Subscription já está cancelada, pulando', {
          subscriptionId: dbSubscription.id,
        });
        return;
      }

      await tx.subscription.update({
        where: { id: dbSubscription.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
        },
      });
    });
  }
}

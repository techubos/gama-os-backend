import express, { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { SubscriptionController } from './subscription.controller.js';
import { WebhookController } from './webhook.controller.js';

const router = Router();

// Webhook routes - sem autenticação, com raw body para validação de signature
router.post('/webhooks/asaas', express.raw({ type: 'application/json' }), WebhookController.handleAsaasWebhook);

// Authenticated routes
router.use(authenticate);
router.use(injectTenant);

router.get('/my-plan', SubscriptionController.getMyPlan);
router.get('/plan', SubscriptionController.getPlanInfo);
router.get('/limits', SubscriptionController.getLimits);
router.post('/upgrade', SubscriptionController.upgradePlan);
router.post('/cancel', SubscriptionController.cancelSubscription);

export { router as subscriptionRoutes };

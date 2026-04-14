import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { AffiliateController } from './affiliate.controller.js';
import { adminLimiter } from '../../middleware/rate-limit.js';

const router = Router();

// Todas as rotas precisam de autenticação + tenant + rate limiting + permissão
router.use(authenticate);
router.use(injectTenant);
router.use(adminLimiter);

// CRUD
router.get('/', requirePermission('affiliates:read'), AffiliateController.list);
router.post('/', requirePermission('affiliates:write'), AffiliateController.create);
router.get('/dashboard/:id', requirePermission('affiliates:read'), AffiliateController.dashboard);
router.get('/:id', requirePermission('affiliates:read'), AffiliateController.getById);
router.patch('/:id', requirePermission('affiliates:write'), AffiliateController.update);

// Recursos específicos
router.get('/:id/referrals', requirePermission('affiliates:read'), AffiliateController.getReferrals);
router.get('/:id/commissions', requirePermission('affiliates:read'), AffiliateController.getCommissions);
router.post('/:id/approve-commission', requirePermission('affiliates:write'), AffiliateController.approveCommission);
router.post('/:id/mark-paid', requirePermission('affiliates:write'), AffiliateController.markPaid);

export { router as affiliateRoutes };

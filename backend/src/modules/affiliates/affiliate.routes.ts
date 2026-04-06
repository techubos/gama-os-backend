import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { AffiliateController } from './affiliate.controller.js';
import { adminLimiter } from '../../middleware/rate-limit.js';

const router = Router();

// Todas as rotas precisam de autenticação + rate limiting
router.use(authenticate);
router.use(injectTenant);
router.use(adminLimiter);

// CRUD
router.get('/', AffiliateController.list);
router.post('/', AffiliateController.create);
router.get('/dashboard/:id', AffiliateController.dashboard);
router.get('/:id', AffiliateController.getById);
router.patch('/:id', AffiliateController.update);

// Recursos específicos
router.get('/:id/referrals', AffiliateController.getReferrals);
router.get('/:id/commissions', AffiliateController.getCommissions);
router.post('/:id/approve-commission', AffiliateController.approveCommission);
router.post('/:id/mark-paid', AffiliateController.markPaid);

export { router as affiliateRoutes };
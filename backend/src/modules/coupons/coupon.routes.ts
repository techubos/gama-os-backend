import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { CouponController } from './coupon.controller.js';
import { adminLimiter } from '../../middleware/rate-limit.js';

const router = Router();

// Todas as rotas precisam de autenticação + tenant + rate limiting
router.use(authenticate);
router.use(injectTenant);
router.use(adminLimiter);

// CRUD - precisam de permissão
router.get('/', requirePermission('coupons:read'), CouponController.list);
router.post('/', requirePermission('coupons:write'), CouponController.create);
router.get('/validate/:code', CouponController.validate); // Público para onboarding
router.get('/:id', requirePermission('coupons:read'), CouponController.getById);
router.patch('/:id', requirePermission('coupons:write'), CouponController.update);
router.delete('/:id', requirePermission('coupons:write'), CouponController.delete);

// Incrementar uso (após cadastro válido)
router.post('/:id/increment-usage', requirePermission('coupons:write'), CouponController.incrementUsage);

export { router as couponRoutes };

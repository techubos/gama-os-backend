import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { CouponController } from './coupon.controller.js';
import { adminLimiter } from '../../middleware/rate-limit.js';

const router = Router();

// Todas as rotas precisam de autenticação + rate limiting
router.use(authenticate);
router.use(injectTenant);
router.use(adminLimiter);

// CRUD
router.get('/', CouponController.list);
router.post('/', CouponController.create);
router.get('/validate/:code', CouponController.validate);
router.get('/:id', CouponController.getById);
router.patch('/:id', CouponController.update);
router.delete('/:id', CouponController.delete);

// Incrementar uso (após cadastro válido)
router.post('/:id/increment-usage', CouponController.incrementUsage);

export { router as couponRoutes };
import { Router } from 'express';
import { SaleController } from './sale.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody } from '../../middleware/validate.js';
import { calculateSaleSchema } from './sale.schemas.js';

const router = Router();

// Protegido pelo globalRbacMiddleware

/**
 * @route POST /api/pdv/calculate
 * @desc Calcula totais, taxas e descontos da venda (Zero math on frontend)
 */
router.post('/calculate', requirePermission('sales:create'), validateBody(calculateSaleSchema), SaleController.calculate);

export { router as pdvRoutes };

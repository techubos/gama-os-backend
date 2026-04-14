import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { DevicePurchaseController } from './purchase.controller.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { createPurchaseSchema, listPurchasesSchema } from './purchase.schemas.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);

router.get('/', requirePermission('sales:read'), validateQuery(listPurchasesSchema), DevicePurchaseController.list);
router.post('/', requirePermission('sales:create'), validateBody(createPurchaseSchema), DevicePurchaseController.create);

export { router as devicePurchaseRoutes };

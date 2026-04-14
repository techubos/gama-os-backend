import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { DeviceTradeInController } from './tradein.controller.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { createTradeInSchema, listTradeInsSchema } from './tradein.schemas.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);

router.get('/', requirePermission('sales:read'), validateQuery(listTradeInsSchema), DeviceTradeInController.list);
router.post('/', requirePermission('sales:create'), validateBody(createTradeInSchema), DeviceTradeInController.create);

export { router as deviceTradeInRoutes };

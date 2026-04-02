import { Router } from 'express';
import { DeviceTradeInController } from './tradein.controller.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { createTradeInSchema, listTradeInsSchema } from './tradein.schemas.js';

const router = Router();

router.get('/', requirePermission('sales:read'), validateQuery(listTradeInsSchema), DeviceTradeInController.list);
router.post('/', requirePermission('sales:create'), validateBody(createTradeInSchema), DeviceTradeInController.create);

export { router as deviceTradeInRoutes };

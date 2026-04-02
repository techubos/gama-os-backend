import { Router } from 'express';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody } from '../../middleware/validate.js';
import { createDeviceSaleSchema } from './device-sale.schemas.js';
import { DeviceSaleController } from './device-sale.controller.js';

const router = Router();

// POST /api/device-sales
router.post(
    '/',
    requirePermission('sales:create'),
    validateBody(createDeviceSaleSchema),
    DeviceSaleController.create
);

export { router as deviceSaleRoutes };

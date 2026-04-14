import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { DeviceController } from './device.controller.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { createDeviceSchema, listDevicesSchema, updateDeviceSchema } from './device.schemas.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);

router.get('/', requirePermission('sales:read'), validateQuery(listDevicesSchema), DeviceController.list);
router.post('/', requirePermission('sales:create'), validateBody(createDeviceSchema), DeviceController.create);
router.get('/:id', requirePermission('sales:read'), DeviceController.getById);
router.put('/:id', requirePermission('sales:update'), validateBody(updateDeviceSchema), DeviceController.update);

export { router as deviceRoutes };

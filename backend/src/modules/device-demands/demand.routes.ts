import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { DeviceDemandController } from './demand.controller.js';
import { createDemandSchema, listDemandsSchema, updateDemandSchema } from './demand.schemas.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);

router.get('/', requirePermission('sales:read'), validateQuery(listDemandsSchema), DeviceDemandController.list);
router.post('/', requirePermission('sales:create'), validateBody(createDemandSchema), DeviceDemandController.create);
router.put('/:id', requirePermission('sales:update'), validateBody(updateDemandSchema), DeviceDemandController.update);

export { router as deviceDemandRoutes };

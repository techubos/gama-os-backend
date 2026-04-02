import { Router } from 'express';
import { WarrantyController } from './warranty.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission, requireAnyPermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { microCache } from '../../middleware/cache.middleware.js';
import { createWarrantySchema, updateWarrantyStatusSchema, claimWarrantySchema, listWarrantiesSchema } from './warranty.schemas.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);

router.get('/',
    requireAnyPermission(['warranties:read', 'os:read']),
    validateQuery(listWarrantiesSchema.shape.query),
    WarrantyController.list
);

router.get('/metrics',
    requireAnyPermission(['warranties:read', 'os:read']),
    microCache(5),
    WarrantyController.getMetrics
);

router.get('/expiring',
    requireAnyPermission(['warranties:read', 'os:read']),
    WarrantyController.list
);

router.get('/:id',
    requireAnyPermission(['warranties:read', 'os:read']),
    WarrantyController.getById
);

router.post('/',
    requirePermission('warranties:create'),
    validateBody(createWarrantySchema.shape.body),
    WarrantyController.create
);

router.post('/:id/claim',
    requirePermission('warranties:claim'),
    validateBody(claimWarrantySchema.shape.body),
    WarrantyController.claim
);

router.patch('/:id/status',
    requirePermission('warranties:update'),
    validateBody(updateWarrantyStatusSchema.shape.body),
    WarrantyController.updateStatus
);

export const warrantyRoutes = router;

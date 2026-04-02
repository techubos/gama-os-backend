import { Router } from 'express';
import { TaskController } from './task.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { createTaskSchema, updateTaskStatusSchema, listTasksSchema } from './task.schemas.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);

router.get('/',
    requirePermission('tasks:read'),
    validateQuery(listTasksSchema.shape.query),
    TaskController.list
);

router.get('/today',
    requirePermission('tasks:read'),
    TaskController.getToday
);

router.post('/',
    requirePermission('tasks:create'),
    validateBody(createTaskSchema.shape.body),
    TaskController.create
);

router.patch('/:id/status',
    requirePermission('tasks:update'),
    validateBody(updateTaskStatusSchema.shape.body),
    TaskController.updateStatus
);

router.delete('/:id',
    requirePermission('tasks:delete'),
    TaskController.delete
);

export const taskRoutes = router;

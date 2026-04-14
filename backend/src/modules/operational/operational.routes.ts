import { Router } from 'express';
import { OperationalController } from './operational.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody } from '../../middleware/validate.js';
import { updateKanbanSchema } from './operational.schemas.js';

const router = Router();

// Todas as rotas operacionais exigem autenticação
router.use(authenticate);
router.use(injectTenant);

router.get('/hub', requirePermission('dashboard:read'), OperationalController.getHubData);
router.patch('/kanban/:id', requirePermission('dashboard:write'), validateBody(updateKanbanSchema), OperationalController.updateKanban);

export { router as operationalRoutes };

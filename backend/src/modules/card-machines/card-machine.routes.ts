import { Router } from 'express';
import { CardMachineController } from './card-machine.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { requireFeature } from '../../middleware/plan-guard.middleware.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { createCardMachineSchema, updateCardMachineSchema, simulateFeeSchema, simulateVolumeSchema, conciliationSchema, machineStatsQuerySchema, conciliationQuerySchema } from './card-machine.schemas.js';

const router = Router();

// Todas as máquinas de cartão são ESCALA+
router.use(authenticate);
router.use(injectTenant);
router.use(requireFeature('MAQUININHAS'));

// Rota Específica de Simulação (antes de /:id para evitar conflito de params)
router.post('/simulate-fee', requirePermission('sales:create'), validateBody(simulateFeeSchema), CardMachineController.simulateFee);
router.post('/simulate-volume', requirePermission('sales:create'), validateBody(simulateVolumeSchema), CardMachineController.simulateVolume);

// Rotas CRUD
router.get('/insights', requireFeature('MAQUININHAS_INSIGHTS'), requirePermission('settings:read'), CardMachineController.getInsights);
router.get('/stats', requirePermission('reports:read'), validateQuery(machineStatsQuerySchema), CardMachineController.getMachineStats);
router.get('/conciliation', requireFeature('MAQUININHAS_CONCILIACAO'), requirePermission('reports:read'), validateQuery(conciliationQuerySchema), CardMachineController.getConciliation);
router.get('/', requirePermission('settings:read'), CardMachineController.list);
router.post('/', requirePermission('settings:update'), validateBody(createCardMachineSchema), CardMachineController.create);
router.get('/:id', requirePermission('settings:read'), CardMachineController.getById);
router.put('/:id', requirePermission('settings:update'), validateBody(updateCardMachineSchema), CardMachineController.update);

export { router as cardMachineRoutes };

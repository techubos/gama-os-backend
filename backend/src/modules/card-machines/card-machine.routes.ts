import { Router } from 'express';
import { CardMachineController } from './card-machine.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody } from '../../middleware/validate.js';
import { createCardMachineSchema, updateCardMachineSchema, simulateFeeSchema, simulateVolumeSchema } from './card-machine.schemas.js';

const router = Router();

// Todas as rotas agora são protegidas pelo globalRbacMiddleware no app.ts

// Rota Específica de Simulação (antes de /:id para evitar conflito de params)
router.post('/simulate-fee', requirePermission('sales:create'), validateBody(simulateFeeSchema), CardMachineController.simulateFee);
router.post('/simulate-volume', requirePermission('sales:create'), validateBody(simulateVolumeSchema), CardMachineController.simulateVolume);

// Rotas CRUD
router.get('/insights', requirePermission('settings:read'), CardMachineController.getInsights);
router.get('/stats', requirePermission('reports:read'), CardMachineController.getMachineStats); // Stats reais por período
router.get('/conciliation', requirePermission('reports:read'), CardMachineController.getConciliation); // Conciliação
router.get('/', requirePermission('settings:read'), CardMachineController.list);
router.post('/', requirePermission('settings:update'), validateBody(createCardMachineSchema), CardMachineController.create);
router.get('/:id', requirePermission('settings:read'), CardMachineController.getById);
router.put('/:id', requirePermission('settings:update'), validateBody(updateCardMachineSchema), CardMachineController.update);

export { router as cardMachineRoutes };

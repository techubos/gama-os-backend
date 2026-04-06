import { Router } from 'express';
import { GoalController } from './goal.controller.js';
import { authenticate as requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permissions.js';
import { injectTenant as requireTenant } from '../../middleware/tenant.js';
import { requireFeature } from '../../middleware/plan-guard.middleware.js';

const router = Router();

router.use(requireAuth);
router.use(requireTenant);
router.use(requireFeature('METAS'));

// GET /api/goals - Listar metas
router.get('/', requirePermission('goals:read'), GoalController.list);

// GET /api/goals/dashboard - Resumo, história e evolução de metas
router.get('/dashboard', requirePermission('goals:read'), GoalController.getDashboard);

// GET /api/goals/with-progress - Listar metas com progresso calculado
router.get('/with-progress', requirePermission('goals:read'), GoalController.listWithProgress);

// POST /api/goals - Criar meta
router.post('/', requirePermission('goals:write'), GoalController.create);

// POST /api/goals/simulate - Simular projeção
router.post('/simulate', requirePermission('goals:read'), GoalController.simulate);

// GET /api/goals/:id - Destalhes de meta
router.get('/:id', requirePermission('goals:read'), GoalController.getById);

// PUT /api/goals/:id - Atualizar meta
router.put('/:id', requirePermission('goals:write'), GoalController.update);

// GET /api/goals/:id/progress - Retornar o progresso autocalculado
router.get('/:id/progress', requirePermission('goals:read'), GoalController.getProgress);

export { router as goalRoutes };

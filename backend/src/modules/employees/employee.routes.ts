import { Router } from 'express';
import { EmployeeController } from './employee.controller.js';
import { authenticate as requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permissions.js';
import { injectTenant as requireTenant } from '../../middleware/tenant.js';
import { requireFeature } from '../../middleware/plan-guard.middleware.js';
import { microCache } from '../../middleware/cache.middleware.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { createCommissionRuleSchema, updateCommissionRuleSchema, listEmployeesSchema } from './employee.schemas.js';

const router = Router();

router.use(requireAuth);
router.use(requireTenant);
router.use(requireFeature('FUNCIONARIOS'));

// GET /api/employees - Listar todos funcionários da loja
router.get('/', requirePermission('employees:read'), validateQuery(listEmployeesSchema), EmployeeController.list);

// GET /api/employees/ranking - Ranking de performance
router.get('/ranking', requirePermission('employees:read'), microCache(5), EmployeeController.getRanking);

// GET /api/employees/closing - Fechamento mensal
router.get('/closing', requirePermission('employees:read'), EmployeeController.getClosingData);

// GET /api/employees/logs - Logs de auditoria
router.get('/logs', requirePermission('employees:read'), EmployeeController.getLogs);

// GET /api/employees/store-performance - Performance global da loja
router.get('/store-performance', requirePermission('employees:read'), microCache(5), EmployeeController.getStorePerformance);

// GET /api/employees/alerts - Alertas de performance
router.get('/alerts', requirePermission('employees:read'), EmployeeController.getPerformanceAlerts);

// POST /api/employees - Criar novo funcionário
router.post('/', requirePermission('employees:write'), EmployeeController.create);

// GET /api/employees/:id - Obter detalhes do funcionário
router.get('/:id', requirePermission('employees:read'), EmployeeController.getById);

// PUT /api/employees/:id - Atualizar funcionário
router.put('/:id', requirePermission('employees:write'), EmployeeController.update);

// GET /api/employees/:id/performance - Performance de vendas/OS
router.get('/:id/performance', requirePermission('employees:read'), EmployeeController.getPerformance);

// GET /api/employees/:id/commissions - Extrato de comissões
router.get('/:id/commissions', requirePermission('employees:read'), EmployeeController.getCommissions);

// Regras de Comissão (Configurações)
router.get('/commission-rules', requirePermission('employees:read'), EmployeeController.getCommissionRules);
router.post('/commission-rules', requirePermission('employees:write'), validateBody(createCommissionRuleSchema), EmployeeController.createCommissionRule);
router.put('/commission-rules/:id', requirePermission('employees:write'), validateBody(updateCommissionRuleSchema), EmployeeController.updateCommissionRule);



// Relatórios
router.get('/:userId/closing-pdf', requirePermission('employees:read'), EmployeeController.downloadClosingPdf);

export { router as employeeRoutes };

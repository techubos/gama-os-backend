import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { CashRegisterController } from './cash-register.controller.js';

const router = Router();

// Todas as rotas de caixa exigem autenticação e tenant
router.use(authenticate);
router.use(injectTenant);

// Lista todos os caixas da loja (histórico / insights)
router.get('/', requirePermission('financial:cash_register:read'), CashRegisterController.listAll);
router.get('/insights', requirePermission('financial:cash_register:read'), CashRegisterController.getInsights);

// Operações do caixa atual do usuário logado
router.get('/current', requirePermission('financial:cash_register:read'), CashRegisterController.getCurrent);
router.get('/warnings', requirePermission('financial:cash_register:read'), CashRegisterController.getPendingWarnings);
router.post('/open', requirePermission('financial:cash_register:write'), CashRegisterController.open);
router.post('/movements', requirePermission('financial:cash_register:write'), CashRegisterController.addMovement);
router.post('/close', requirePermission('financial:cash_register:write'), CashRegisterController.close);

export { router as cashRegisterRoutes };

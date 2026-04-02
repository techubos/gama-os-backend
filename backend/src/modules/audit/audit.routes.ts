import { Router } from 'express';
import { AuditController } from './audit.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { asyncControllerWrapper } from '../../middleware/async-handler.js';

const router = Router();

// Apenas usuários com permissão 'audit:read' (ou OWNER/SUPER_ADMIN) podem ver auditorias
router.use(authenticate);
router.use(injectTenant);
router.use(requirePermission('audit:read'));

// ✅ CORREÇÃO: Substituído .catch(console.error) por asyncControllerWrapper
// Isso garante que erros sejam tratados corretamente e retornem resposta HTTP adequada
router.get('/', asyncControllerWrapper(AuditController.list));
router.get('/stats', asyncControllerWrapper(AuditController.getDashboardStats));
router.get('/critical', asyncControllerWrapper(AuditController.getCritical));
router.get('/user/:id', asyncControllerWrapper(AuditController.getByUser));

export default router;

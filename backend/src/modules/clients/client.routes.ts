import { Router } from 'express';
import { ClientController } from './client.controller.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { validateId } from '../../middleware/validate-id.js';
import { createClientSchema, updateClientSchema, listClientsSchema } from './client.schemas.js';

const router = Router();

// Todas as rotas agora são protegidas pelo globalRbacMiddleware no app.ts

// GET /api/clients/stats - Estatísticas para KPIs (MÉDIO 13 fix)
router.get(
    '/stats',
    requirePermission('clients:read'),
    ClientController.getStats
);

// GET /api/clients
router.get(
    '/',
    requirePermission('clients:read'),
    validateQuery(listClientsSchema),
    ClientController.list
);

// POST /api/clients
router.post(
    '/',
    requirePermission('clients:create'),
    validateBody(createClientSchema),
    ClientController.create
);

// GET /api/clients/:id
router.get(
    '/:id',
    requirePermission('clients:read'),
    validateId('id'),
    ClientController.getById
);

// PUT /api/clients/:id
router.put(
    '/:id',
    requirePermission('clients:update'),
    validateId('id'),
    validateBody(updateClientSchema),
    ClientController.update
);

// ==========================================
// LGPD: DIREITO AO ESQUECIMENTO E PORTABILIDADE
// ==========================================

// DELETE /api/clients/:id - Anonimiza cliente (LGPD Art. 17)
router.delete(
    '/:id',
    requirePermission('clients:delete'), // Requer permissão específica
    validateId('id'),
    ClientController.anonymize
);

// GET /api/clients/:id/export - Exporta dados do cliente (LGPD Art. 18)
router.get(
    '/:id/export',
    requirePermission('clients:read'), // Mesmo acesso que leitura normal
    validateId('id'),
    ClientController.exportClientData
);

// ==========================================
// SAÚDE DO CLIENTE (CRM)
// ==========================================

// GET /api/clients/health/at-risk - Lista clientes em risco
router.get(
    '/health/at-risk',
    requirePermission('clients:read'),
    ClientController.getAtRiskClients
);

// POST /api/clients/:id/reactivate - Reativa cliente
router.post(
    '/:id/reactivate',
    requirePermission('clients:update'),
    validateId('id'),
    ClientController.reactivateClient
);

// POST /api/clients/health/recalculate - Recalcula todos os scores (admin)
router.post(
    '/health/recalculate',
    requirePermission('clients:update'),
    ClientController.recalculateAllClients
);

export { router as clientRoutes };

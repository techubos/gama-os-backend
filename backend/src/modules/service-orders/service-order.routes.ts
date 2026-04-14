import { Router } from 'express';
import { ServiceOrderController } from './service-order.controller.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import {
    createServiceOrderSchema,
    updateServiceOrderSchema,
    updateStatusSchema,
    createPaymentSchema,
    updateKanbanSchema,
    calculateServiceOrderSchema,
    calculatePaymentSchema,
    listServiceOrdersSchema,
} from './service-order.schemas.js';

const router = Router();

// ============================
// ROTA PÚBLICA (sem auth)
// ============================
router.get('/portal/:token', ServiceOrderController.getPortal);

// ============================
// ROTAS AUTENTICADAS (Protegido pelo globalRbacMiddleware)
// ============================

// GET /api/service-orders/metrics (Obrigatório vir ANTES de /:id para não conflitar)
router.get(
    '/metrics',
    requirePermission('service_orders:read'),
    ServiceOrderController.getOperationalMetrics
);

// GET /api/service-orders
router.get(
    '/',
    requirePermission('service_orders:read'),
    validateQuery(listServiceOrdersSchema),
    ServiceOrderController.list
);

// GET /api/service-orders/next-number
router.get(
    '/next-number',
    requirePermission('service_orders:read'),
    ServiceOrderController.getNextNumber
);

// POST /api/service-orders/calculate
router.post(
    '/calculate',
    requirePermission('service_orders:read'),
    validateBody(calculateServiceOrderSchema),
    ServiceOrderController.calculate
);

// POST /api/service-orders
router.post(
    '/',
    requirePermission('service_orders:create'),
    validateBody(createServiceOrderSchema),
    ServiceOrderController.create
);

// GET /api/service-orders/:id
router.get(
    '/:id',
    requirePermission('service_orders:read'),
    ServiceOrderController.getById
);

// PUT /api/service-orders/:id
router.put(
    '/:id',
    requirePermission('service_orders:update'),
    validateBody(updateServiceOrderSchema),
    ServiceOrderController.update
);

// PATCH /api/service-orders/:id/status
router.patch(
    '/:id/status',
    requirePermission('service_orders:update'),
    validateBody(updateStatusSchema),
    ServiceOrderController.updateStatus
);

// PATCH /api/service-orders/:id/kanban
router.patch(
    '/:id/kanban',
    requirePermission('service_orders:update'),
    validateBody(updateKanbanSchema),
    ServiceOrderController.updateKanbanStatus
);

// POST /api/service-orders/:id/payment
router.post(
    '/:id/payment',
    requirePermission('service_orders:payment'),
    validateBody(createPaymentSchema),
    ServiceOrderController.addPayment
);

// POST /api/service-orders/:id/payment/calculate
router.post(
    '/:id/payment/calculate',
    requirePermission('service_orders:payment'),
    validateBody(calculatePaymentSchema),
    ServiceOrderController.calculatePayment
);

// POST /api/service-orders/:id/portal-token
router.post(
    '/:id/portal-token',
    requirePermission('service_orders:read'),
    ServiceOrderController.generatePortalToken
);

export { router as serviceOrderRoutes };

import { Router } from 'express';
import { QuoteController } from './quote.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { requireFeature } from '../../middleware/plan-guard.middleware.js';
import { microCache } from '../../middleware/cache.middleware.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import {
    createQuoteSchema,
    updateQuoteSchema,
    updateQuoteStatusSchema,
    convertQuoteSchema,
    listQuotesSchema,
    previewQuoteSchema,
    validateConversionSchema,
    dashboardStatsQuerySchema
} from './quote.schemas.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);
router.use(requireFeature('ORCAMENTOS'));

// GET /api/quotes
router.get('/',
    requirePermission('quotes:read'),
    validateQuery(listQuotesSchema.shape.query),
    QuoteController.list
);

// GET /api/quotes/sellers (Lista vendedores para o select do orçamento)
router.get('/sellers',
    requirePermission('quotes:read'),
    QuoteController.listSellers
);

// GET /api/quotes/dashboard (Métricas consolidadas)
router.get('/dashboard',
    requirePermission('quotes:read'),
    microCache(5),
    validateQuery(dashboardStatsQuerySchema),
    QuoteController.getDashboardStats
);

// GET /api/quotes/pipeline (Dados para o kanban)
router.get('/pipeline',
    requirePermission('quotes:read'),
    QuoteController.getPipelineData
);

// GET /api/quotes/metrics (Métricas avançadas)
router.get('/metrics',
    requirePermission('quotes:read'),
    microCache(5),
    QuoteController.getAdvancedMetrics
);

// POST /api/quotes/preview (Engine Matemático - Zero cálculo no frontend)
router.post('/preview',
    requirePermission('quotes:read'), // Apenas ler já permite simular
    validateBody(previewQuoteSchema.shape.body),
    QuoteController.preview
);

// POST /api/quotes (Criar)
router.post('/',
    requirePermission('quotes:create'),
    validateBody(createQuoteSchema.shape.body),
    QuoteController.create
);

// GET /api/quotes/:id (Ler específico)
router.get('/:id',
    requirePermission('quotes:read'),
    QuoteController.getById
);

// PUT /api/quotes/:id (Editar - Feature Nova)
router.put('/:id',
    requirePermission('quotes:update'),
    validateBody(updateQuoteSchema.shape.body),
    QuoteController.update
);

// PATCH /api/quotes/:id/status (Mover no Kanban)
router.patch('/:id/status',
    requirePermission('quotes:update'),
    validateBody(updateQuoteStatusSchema.shape.body),
    QuoteController.updateStatus
);

// POST /api/quotes/:id/convert (Converter para Venda/OS de um cenário específico)
router.post('/:id/convert',
    requirePermission('quotes:update'), // Update
    requirePermission('os:create'), // Precisa ter permissão de OS também
    validateBody(convertQuoteSchema.shape.body as any),
    QuoteController.convertToOrder
);

// DELETE /api/quotes/:id (Excluir Orçamento)
router.delete('/:id',
    requirePermission('quotes:delete'),
    QuoteController.delete
);

// ==========================================
// EXPIRAÇÃO + CONVERSÃO SEGURA
// ==========================================
// POST /api/quotes/expire (Expira orçamentos SENT manualmente)
router.post('/expire',
    requirePermission('quotes:update'),
    QuoteController.expireQuotes
);

// GET /api/quotes/approved-without-os (Lista orçamentos APPROVED sem OS)
router.get('/approved-without-os',
    requirePermission('quotes:read'),
    QuoteController.getApprovedWithoutOs
);

// POST /api/quotes/validate-conversion (Valida se pode converter)
router.post('/validate-conversion',
    requirePermission('quotes:read'),
    validateBody(validateConversionSchema.shape.body),
    QuoteController.validateConversion
);

export const quoteRoutes = router;

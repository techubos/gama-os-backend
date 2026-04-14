import { Router } from 'express';
import { ProductController } from './product.controller.js';
import { prisma } from '../../config/database.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { createProductSchema, updateProductSchema, listProductsSchema, stockEntrySchema, listMovementsSchema } from './product.schemas.js';
import { AuthenticatedRequest } from '../../types/index.js';

const router = Router();

// Protegido pelo globalRbacMiddleware

// Rotas Específicas
router.get('/movements', requirePermission('products:read'), validateQuery(listMovementsSchema), ProductController.listMovements);
router.get('/critical', requirePermission('products:read'), ProductController.getCriticalProducts);
router.get('/public', async (req, res) => {
    try {
        // Security: storeId vem do token JWT (injectTenant), não do query param
        // Isso impede que um usuário veja produtos de outra loja
        const authReq = req as AuthenticatedRequest;
        const storeId = authReq.storeId;

        if (!storeId) {
            return res.status(400).json({ success: false, error: 'storeId não encontrado' });
        }

        const products = await prisma.product.findMany({
            where: { storeId, showOnline: true },
            select: { id: true, name: true, description: true, salePrice: true, category: true, photos: true },
            take: 500, // SECURITY: hard limit to prevent unbounded query DoS
        });
        res.json({ success: true, data: products });
    } catch (error: any) {
        // Log error for debugging - this is a read-only public endpoint so we return empty rather than throw
        console.error('[ProductRoutes] Error fetching public products:', error);
        res.status(500).json({ success: false, error: 'Erro interno do servidor' });
    }
});
router.post('/validate-for-os', requirePermission('service_orders:create'), ProductController.validateForOs);

// Rotas CRUD
router.get('/', requirePermission('products:read'), validateQuery(listProductsSchema), ProductController.list);
router.post('/', requirePermission('products:create'), validateBody(createProductSchema), ProductController.create);
router.get('/:id', requirePermission('products:read'), ProductController.getById);
router.put('/:id', requirePermission('products:update'), validateBody(updateProductSchema), ProductController.update);

router.post('/:id/stock-entry', requirePermission('products:update'), validateBody(stockEntrySchema), ProductController.stockEntry);

export { router as productRoutes };

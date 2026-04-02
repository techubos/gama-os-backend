import { Router } from 'express';
import { SaleController } from './sale.controller.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { createSaleSchema, listSalesSchema, calculateSaleSchema, exportSalesSchema } from './sale.schemas.js';

const router = Router();

// Protegido pelo globalRbacMiddleware

router.post('/calculate', requirePermission('sales:create'), validateBody(calculateSaleSchema), SaleController.calculate);
router.get('/today-stats', requirePermission('sales:read'), SaleController.getTodayStats);
router.post('/', requirePermission('sales:create'), validateBody(createSaleSchema), SaleController.create);
router.get('/', requirePermission('sales:read'), validateQuery(listSalesSchema), SaleController.list);
router.get('/export/pdf', requirePermission('sales:read'), validateQuery(exportSalesSchema), SaleController.exportPdf);
router.get('/export/xlsx', requirePermission('sales:read'), validateQuery(exportSalesSchema), SaleController.exportXlsx);
router.get('/:id', requirePermission('sales:read'), SaleController.getById);
router.post('/:id/cancel', requirePermission('sales:update'), SaleController.cancel);

export { router as saleRoutes };

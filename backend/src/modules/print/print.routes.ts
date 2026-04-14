import { Router } from 'express';
import { PrintController } from './print.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { microCache } from '../../middleware/cache.middleware.js';
import { asyncControllerWrapper } from '../../middleware/async-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { updatePrintConfigSchema, updateGlobalPrintConfigSchema, previewHtmlSchema } from './print.schemas.js';

const router = Router();

// Protegido pelo globalRbacMiddleware

// ✅ CORREÇÃO: Substituído .catch(console.error) por asyncControllerWrapper
router.get('/os/public/:id', requirePermission('os:read'), asyncControllerWrapper(PrintController.printOS));
router.get('/sale/public/:id', requirePermission('sales:read'), asyncControllerWrapper(PrintController.printSale));
router.get('/tradein/public/:id', requirePermission('sales:read'), asyncControllerWrapper(PrintController.printTradeIn));
router.get('/quote/public/:id', requirePermission('quotes:read'), asyncControllerWrapper(PrintController.printQuote));
router.get('/movement/public/:id', requirePermission('inventory:read'), asyncControllerWrapper(PrintController.printStockMovement));
router.get('/shopping-list/public', requirePermission('inventory:read'), asyncControllerWrapper(PrintController.printShoppingList));
router.get('/closing/public/:userId/:month', requirePermission('employees:read'), asyncControllerWrapper(PrintController.printClosing));
router.post('/preview-html', requirePermission('os:read'), validateBody(previewHtmlSchema), asyncControllerWrapper(PrintController.previewHtml));
router.get('/sample/:docType', requirePermission('os:read'), asyncControllerWrapper(PrintController.getSampleData));

// Configurações
router.get('/configs', requirePermission('settings:read'), microCache(5), asyncControllerWrapper(PrintController.getConfigs));
router.post('/config', requirePermission('settings:write'), validateBody(updatePrintConfigSchema), asyncControllerWrapper(PrintController.updateConfig));
router.post('/config/global', requirePermission('settings:write'), validateBody(updateGlobalPrintConfigSchema), asyncControllerWrapper(PrintController.updateGlobalConfig));

export default router;

import { Router } from 'express';
import { ReportsController } from './controllers/reports.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { microCache } from '../../middleware/cache.middleware.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);
router.use(requirePermission('reports:read'));

router.get('/executive', microCache(10), asyncHandler(ReportsController.getExecutiveSummary));
router.get('/overview', microCache(10), asyncHandler(ReportsController.getOverview));
router.get('/insights', microCache(10), asyncHandler(ReportsController.getInsights));
router.get('/alerts', microCache(10), asyncHandler(ReportsController.getAlerts));
router.post('/alerts', asyncHandler(ReportsController.createAlert));
router.delete('/alerts/:id', asyncHandler(ReportsController.removeAlert));

router.get('/schedules', microCache(10), asyncHandler(ReportsController.getSchedules));
router.post('/schedules', asyncHandler(ReportsController.createSchedule));
router.delete('/schedules/:id', asyncHandler(ReportsController.removeSchedule));
router.get('/health-center', microCache(10), asyncHandler(ReportsController.getHealthCenter));
router.get('/sales', microCache(10), asyncHandler(ReportsController.getOverview));
router.get('/financial', microCache(10), asyncHandler(ReportsController.getFinances));
router.get('/inventory', microCache(10), asyncHandler(ReportsController.getInventory));
router.get('/stock', microCache(10), asyncHandler(ReportsController.getInventory)); // Alias para falha segura
router.get('/team', microCache(10), asyncHandler(ReportsController.getTeam));
router.get('/os', microCache(10), asyncHandler(ReportsController.getOS));
router.get('/devices', microCache(10), asyncHandler(ReportsController.getDevices));
router.get('/export/csv', asyncHandler(ReportsController.exportCSV));
router.get('/export/pdf', asyncHandler(ReportsController.exportPDF));
router.get('/export/excel', asyncHandler(ReportsController.exportExcel));

// Componentes do Construtor de Relatórios
router.post('/builder/generate', asyncHandler(ReportsController.generateBuilderReport));
router.post('/builder/export/pdf', asyncHandler(ReportsController.exportBuilderPDF));
router.post('/builder/export/excel', asyncHandler(ReportsController.exportBuilderExcel));
router.post('/builder/export/csv', asyncHandler(ReportsController.exportBuilderCSV));
router.get('/builder/saved', microCache(10), asyncHandler(ReportsController.listSavedReports));
router.post('/builder/saved', asyncHandler(ReportsController.createSavedReport));
router.patch('/builder/saved/:id/favorite', asyncHandler(ReportsController.toggleFavorite));
router.delete('/builder/saved/:id', asyncHandler(ReportsController.removeSavedReport));

export default router;

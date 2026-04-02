import { Router } from 'express';
import { DashboardController } from './dashboard.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);

router.get('/summary', DashboardController.getSummary);
router.get('/tv-mode', DashboardController.getTvMode);
router.get('/', DashboardController.getSummary); // Alias para falha segura

export { router as dashboardRoutes };

import { Router } from 'express';
import { AdminController } from './admin.controller.js';
import { requireSuperAdmin } from '../../middleware/super-admin.js';
import { adminLimiter } from '../../middleware/rate-limit.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { listLeadsQuerySchema, leadIdParamSchema, extendTrialSchema, grantPlanSchema, updateVipSchema, updateNotesSchema, sendWhatsAppSchema } from './admin.schemas.js';

const router = Router();

// Todas as rotas exigem Super Admin + rate limiting
router.use(requireSuperAdmin);
router.use(adminLimiter);

// Rotas de Leads
router.get('/leads', validateQuery(listLeadsQuerySchema), AdminController.listLeads);
router.get('/leads/export', validateQuery(listLeadsQuerySchema), AdminController.exportLeads);
router.get('/leads/:id', validateParams(leadIdParamSchema), AdminController.getLeadById);
router.post('/leads/:id/extend-trial', validateParams(leadIdParamSchema), validateBody(extendTrialSchema), AdminController.extendTrial);
router.post('/leads/:id/grant-plan', validateParams(leadIdParamSchema), validateBody(grantPlanSchema), AdminController.grantPlan);
router.patch('/leads/:id/vip', validateParams(leadIdParamSchema), validateBody(updateVipSchema), AdminController.updateVip);
router.patch('/leads/:id/notes', validateParams(leadIdParamSchema), validateBody(updateNotesSchema), AdminController.updateNotes);
router.post('/leads/:id/send-whatsapp', validateParams(leadIdParamSchema), validateBody(sendWhatsAppSchema), AdminController.sendWhatsApp);

// Rotas de Growth
router.get('/growth/metrics', AdminController.getGrowthMetrics);

export default router;

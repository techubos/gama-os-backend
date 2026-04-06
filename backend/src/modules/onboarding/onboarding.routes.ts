import { Router } from 'express';
import { OnboardingController } from './onboarding.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';

const router = Router();

router.use(authenticate);
router.use(injectTenant);

// GET /api/onboarding/status — retorna progresso atual
router.get('/status', OnboardingController.getStatus);

// PATCH /api/onboarding/step/:step — salva dados do step
router.patch('/step/:step', OnboardingController.saveStep);

// POST /api/onboarding/complete — marca como completo
router.post('/complete', OnboardingController.complete);

// POST /api/onboarding/skip — pula step atual
router.post('/skip', OnboardingController.skip);

export { router as onboardingRoutes };
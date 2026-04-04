import { Router } from 'express';
import { TrialController } from './trial.controller.js';
import { publicLimiter } from '../../middleware/rate-limit.js';

const router = Router();

// POST /api/trial/register — criar trial (rate limited)
router.post('/register', publicLimiter, TrialController.register);

// GET /api/trial/confirm/:token — confirmar e-mail
router.get('/confirm/:token', TrialController.confirm);

// POST /api/trial/resend-confirmation — reenviar confirmação (rate limited)
router.post('/resend-confirmation', publicLimiter, TrialController.resendConfirmation);

export default router;

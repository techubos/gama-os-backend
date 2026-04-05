import { Router } from 'express';
import { TrialController } from './trial.controller.js';
import { publicLimiter, trialConfirmLimiter } from '../../middleware/rate-limit.js';

const router = Router();

// POST /api/trial/register — criar trial (rate limited)
router.post('/register', publicLimiter, TrialController.register);

// GET /api/trial/confirm/:token — confirmar e-mail (rate limited para prevnir brute-force)
router.get('/confirm/:token', trialConfirmLimiter, TrialController.confirm);

// POST /api/trial/resend-confirmation — reenviar confirmação (rate limited)
router.post('/resend-confirmation', publicLimiter, TrialController.resendConfirmation);

export default router;

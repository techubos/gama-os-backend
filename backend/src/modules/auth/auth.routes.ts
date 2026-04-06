import { Router } from 'express';
import { AuthController } from './auth.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { validateBody } from '../../middleware/validate.js';
import { loginRateLimit, authLimiter, refreshLimiter } from '../../middleware/rate-limit.js';
import { registerSchema, loginSchema } from './auth.schemas.js';

const router = Router();

// POST /auth/register — Criar loja + owner
router.post(
    '/register',
    validateBody(registerSchema),
    AuthController.register
);

// POST /auth/login — Login (com rate limit)
router.post(
    '/login',
    loginRateLimit,
    validateBody(loginSchema),
    AuthController.login
);

// POST /auth/refresh — Rotação de refresh token
// NÃO usa validateBody porque refreshToken vem do cookie httpOnly, não do body
// ⚠️ SECURITY: Rate limit de 60/min para prevenir token abuse
router.post(
    '/refresh',
    refreshLimiter,
    AuthController.refresh
);

// POST /auth/logout — NÃO exige authenticate
// Permite logout mesmo com token expirado (limpa cookies server-side)
// MID-8: Rate limiting para prevenir abuse
router.post(
    '/logout',
    authLimiter,
    AuthController.logout
);

// GET /auth/me — Dados do user autenticado
router.get(
    '/me',
    authenticate,
    injectTenant,
    AuthController.me
);

export { router as authRoutes };

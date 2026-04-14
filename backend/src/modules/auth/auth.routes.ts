import { Router } from 'express';
import { AuthController } from './auth.controller.js';
import { ForgotPasswordController } from './auth.forgot-password.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { validateBody } from '../../middleware/validate.js';
import { loginRateLimit, authLimiter, refreshLimiter, publicLimiter } from '../../middleware/rate-limit.js';
import { validateCsrfToken } from '../../middleware/csrf.js';
import { registerSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema, switchStoreSchema } from './auth.schemas.js';

const router = Router();

// POST /auth/register — Criar loja + owner
router.post(
    '/register',
    validateBody(registerSchema),
    AuthController.register
);

// POST /auth/login — Login (com rate limit)
// CSRF via global-rbac (já pula rotas públicas automaticamente)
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

// GET /auth/stores — Lista lojas do usuário
router.get(
    '/stores',
    authenticate,
    injectTenant,
    AuthController.getStores
);

// POST /auth/switch-store — Trocar loja ativa
router.post(
    '/switch-store',
    authenticate,
    injectTenant,
    validateBody(switchStoreSchema),
    AuthController.switchStore
);

// ============================================
// CSRF TOKEN (PÚBLICO — para proteção extra no login)
// ============================================

// GET /auth/csrf-token — Gera CSRF token público antes do login
// Permite proteção CSRF mesmo em requests cross-origin para login
router.get('/csrf-token', AuthController.getCsrfToken);

// ============================================
// PASSWORD RESET ROUTES (PÚBLICAS)
// ============================================

// POST /auth/forgot-password — Solicita email de reset
// Rate limited para prevenir abuse (fail-closed: bloqueia se Redis fora)
router.post(
    '/forgot-password',
    loginRateLimit, // fail-closed (bloqueia se Redis fora)
    validateBody(forgotPasswordSchema),
    ForgotPasswordController.requestReset
);

// GET /auth/reset-password/:token — Valida token de reset
// Não requer rate limit pois token é único e não enumerável
router.get(
    '/reset-password/:token',
    ForgotPasswordController.validateToken
);

// POST /auth/reset-password — Reseta senha com token válido
// Rate limited para prevenir brute force do token (fail-closed)
// CSRF validation applied since this is a public mutative endpoint
router.post(
    '/reset-password',
    loginRateLimit, // fail-closed (bloqueia se Redis fora)
    validateBody(resetPasswordSchema),
    validateCsrfToken,
    ForgotPasswordController.resetPassword
);

// ============================================
// LGPD — Dados do usuário
// ============================================

// GET /auth/my-data — Exporta todos os dados do usuário (LGPD Art. 48)
router.get(
    '/my-data',
    authenticate,
    injectTenant,
    AuthController.getMyData
);

// DELETE /auth/my-data — Deleta a conta do usuário (LGPD Art. 17)
router.delete(
    '/my-data',
    authenticate,
    injectTenant,
    AuthController.deleteMyData
);

export { router as authRoutes };

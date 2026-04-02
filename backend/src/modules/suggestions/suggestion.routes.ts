import { Router } from 'express';
import { SuggestionController } from './suggestion.controller.js';
import { requirePermission } from '../../middleware/permissions.js';
import { apiRateLimit } from '../../middleware/rate-limit.js';

const router = Router();

// Base permissions: suggestions:read, suggestions:create, suggestions:vote, suggestions:admin

/**
 * @route GET /api/suggestions
 * @desc List suggestions
 */
router.get(
  '/',
  apiRateLimit,
  requirePermission('suggestions:read'),
  SuggestionController.list
);

/**
 * @route GET /api/suggestions/metrics
 * @desc Get suggestion center metrics
 */
router.get(
  '/metrics',
  apiRateLimit,
  requirePermission('suggestions:read'),
  SuggestionController.getMetrics
);

/**
 * @route POST /api/suggestions
 * @desc Create new suggestion (with spam protection in service)
 */
router.post(
  '/',
  apiRateLimit,
  requirePermission('suggestions:create'),
  SuggestionController.create
);

/**
 * @route POST /api/suggestions/:id/vote
 * @desc Toggle vote for a suggestion
 */
router.post(
  '/:id/vote',
  apiRateLimit,
  requirePermission('suggestions:vote'),
  SuggestionController.vote
);

/**
 * @route POST /api/suggestions/:id/comments
 * @desc Add comment to suggestion
 */
router.post(
  '/:id/comments',
  apiRateLimit,
  requirePermission('suggestions:create'),
  SuggestionController.addComment
);

/**
 * @route PATCH /api/suggestions/:id/status
 * @desc Update suggestion status (Admin)
 */
router.patch(
  '/:id/status',
  apiRateLimit,
  requirePermission('suggestions:admin'),
  SuggestionController.updateStatus
);

// ============================
// ROTAS DE ADMINISTRAÇÃO (SUPER_ADMIN ONLY)
// ============================
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';

// Criar router separado para admin
const adminRouter = Router();
adminRouter.use(authenticate as any, injectTenant as any);

/**
 * @route GET /api/admin/suggestions
 * @desc List all suggestions across all stores (SUPER_ADMIN only)
 */
adminRouter.get(
  '/',
  apiRateLimit,
  async (req, res, next) => {
    // Verificação manual de SUPER_ADMIN
    const user = (req as any).user;
    if (!user || user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Access denied. Super admin required.' });
    }
    next();
  },
  SuggestionController.list
);

/**
 * @route GET /api/admin/suggestions/metrics
 * @desc Get global metrics (SUPER_ADMIN only)
 */
adminRouter.get(
  '/metrics',
  apiRateLimit,
  async (req, res, next) => {
    const user = (req as any).user;
    if (!user || user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Access denied. Super admin required.' });
    }
    next();
  },
  SuggestionController.getMetrics
);

/**
 * @route PATCH /api/admin/suggestions/:id/status
 * @desc Update status (SUPER_ADMIN only)
 */
adminRouter.patch(
  '/:id/status',
  apiRateLimit,
  async (req, res, next) => {
    const user = (req as any).user;
    if (!user || user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Access denied. Super admin required.' });
    }
    next();
  },
  SuggestionController.updateStatus
);

export { adminRouter as adminSuggestionsRouter };

export default router;

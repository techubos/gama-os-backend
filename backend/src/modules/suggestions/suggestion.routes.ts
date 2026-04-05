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

export default router;

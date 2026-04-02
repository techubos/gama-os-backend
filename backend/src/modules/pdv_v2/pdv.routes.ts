import { Router } from 'express';
import { PdvControllerV2 } from './pdv.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';

const router = Router();

/**
 * @route POST /api/pdv_v2/calculate
 * @desc Novo motor de cálculo isolado (RESET TOTAL)
 * Autenticação e Permissão aplicadas LOCALMENTE nesta rota.
 */
router.post('/calculate', authenticate, injectTenant, requirePermission('sales:create'), PdvControllerV2.calculate);

export { router as pdvRoutesV2 };

import { Router } from 'express';
import { TeamController } from './team.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { createTeamSchema, updateTeamSchema, addMemberSchema, teamMemberParamsSchema, rankingQuerySchema, teamIdParamSchema } from './team.schemas.js';

const router = Router();

// Todas as rotas de times exigem autenticação + tenant + permissão
router.use(authenticate);
router.use(injectTenant);

router.get('/ranking', requirePermission('teams:read'), validateQuery(rankingQuerySchema), TeamController.getRanking);
router.post('/', requirePermission('teams:write'), validateBody(createTeamSchema), TeamController.create);
router.get('/', requirePermission('teams:read'), TeamController.list);
router.get('/:id', requirePermission('teams:read'), validateParams(teamIdParamSchema), TeamController.getById);
router.patch('/:id', requirePermission('teams:write'), validateParams(teamIdParamSchema), validateBody(updateTeamSchema), TeamController.update);

// Gestão de Membros
router.post('/:id/members', requirePermission('teams:write'), validateBody(addMemberSchema), TeamController.addMember);
router.delete('/:id/members/:userId', requirePermission('teams:write'), validateParams(teamMemberParamsSchema), TeamController.removeMember);

export default router;

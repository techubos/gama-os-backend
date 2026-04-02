import { Router } from 'express';
import { TeamController } from './team.controller.js';
import { authenticate } from '../../middleware/auth.js';

const router = Router();

// Todas as rotas de times exigem autenticação
router.use(authenticate);

router.get('/ranking', TeamController.getRanking);
router.post('/', TeamController.create);
router.get('/', TeamController.list);
router.get('/:id', TeamController.getById);
router.patch('/:id', TeamController.update);

// Gestão de Membros
router.post('/:id/members', TeamController.addMember);
router.delete('/:id/members/:userId', TeamController.removeMember);

export default router;

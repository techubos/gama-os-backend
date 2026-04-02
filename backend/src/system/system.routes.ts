import { Router, Request, Response, NextFunction } from 'express';
import { SystemController } from './system.controller.js';
import { authenticate } from '../middleware/auth.js';
import { AuthenticatedRequest } from '../types/index.js';
import { ForbiddenError } from '../utils/errors.js';

const router = Router();

// Middleware de autorização para System Brain (Owner e Dev apenas)
const requireDevAccess = (req: Request, _res: Response, next: NextFunction) => {
    const authReq = req as AuthenticatedRequest;
    const allowedRoles = ['SUPER_ADMIN', 'OWNER', 'DEV'];

    if (!allowedRoles.includes(authReq.user.role)) {
        return next(new ForbiddenError('Acesso restrito ao Dev Control Center'));
    }
    next();
};

// Todas as rotas do sistema requerem autenticação e acesso dev
router.use(authenticate);
router.use(requireDevAccess);

router.get('/health', SystemController.getHealth);
router.get('/metrics', SystemController.getMetrics);
router.get('/slow-queries', SystemController.getSlowQueries);
router.get('/errors', SystemController.getErrors);
router.get('/performance', SystemController.getPerformance);

export { router as systemRoutes };

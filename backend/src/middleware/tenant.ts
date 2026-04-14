import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types/index.js';
import { logger } from '../config/logger.js';
import { UnauthorizedError } from '../utils/errors.js';

/**
 * Middleware obrigatório em TODA rota autenticada.
 * storeId SEMPRE vem do JWT token, NUNCA do body/query.
 * 
 * SECURITY HARDENING FASE 3:
 * - Adiciona logging de injeção de tenant
 * - Detecta inconsistências de storeId
 */
export const injectTenant = (
    req: Request,
    _res: Response,
    next: NextFunction
): void => {
    const authReq = req as AuthenticatedRequest;
    
    // storeId deve existir após autenticação
    if (!authReq.user?.storeId) {
        logger.warn('TENANT_INJECTION_FAILED', {
            path: req.method + ' ' + (req.baseUrl || '') + req.path,
            userId: authReq.user?.sub,
            message: 'storeId não encontrado no token JWT'
        });
        
        return next(new UnauthorizedError('Tenant não disponível no token'));
    }
    
    // storeId é extraído do JWT token (imutável)
    authReq.storeId = authReq.user.storeId;
    
    // Log para debug/auditoria (apenas em ambiente dev ou verbose)
    if (process.env.NODE_ENV === 'development') {
        logger.debug('TENANT_INJECTED', {
            path: req.method + ' ' + (req.baseUrl || '') + req.path,
            userId: authReq.user?.sub,
            storeId: authReq.storeId,
            role: authReq.user?.role
        });
    }
    
    next();
};

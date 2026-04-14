import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../types/index.js';
import { logger } from '../config/logger.js';
import { UnauthorizedError } from '../utils/errors.js';

/**
 * Tenant Guard - Valida que o tenant está presente em rotas protegidas
 * 
 * Este middleware DEVE ser usado após injectTenant em todas as rotas protegidas.
 * Garante que req.storeId está sempre definido quando esperado.
 */
export const tenantGuard = (
    req: Request,
    _res: Response,
    next: NextFunction
): void => {
    const authReq = req as AuthenticatedRequest;
    
    // Rota pública - pode não ter tenant
    const path = (req.baseUrl || '') + req.path;
    if (isPublicRoute(path)) {
        return next();
    }
    
    // Rota autenticada deve ter storeId
    if (!authReq.storeId) {
        logger.warn('TENANT_GUARD_VIOLATION', {
            path: req.method + ' ' + path,
            userId: authReq.user?.sub,
            ip: req.ip,
            userAgent: req.headers['user-agent'],
            message: 'Requisição autenticada sem storeId'
        });
        
        return next(new UnauthorizedError('Tenant não identificado para rota protegida'));
    }
    
    // Validar que storeId é formato válido (UUID ou CUID)
    if (!isValidStoreId(authReq.storeId)) {
        logger.warn('TENANT_GUARD_INVALID', {
            path: req.method + ' ' + path,
            userId: authReq.user?.sub,
            storeId: authReq.storeId,
            message: 'storeId inválido detectado'
        });
        
        return next(new UnauthorizedError('Tenant inválido'));
    }
    
    next();
};

/**
 * Rota pública intencional - não requer tenant
 * Estas rotas são deliberadamente públicas e documentadas.
 */
function isPublicRoute(path: string): boolean {
    const publicRoutes = [
        '/api/auth/',           // Login, register
        '/api/health',         // Health check
        '/api/system/health',  // System health
        '/api/system/metrics', // Metrics
        '/api/public/',         // Public endpoints
    ];
    
    return publicRoutes.some(route => path.startsWith(route));
}

/**
 * Validar storeId - Aceita UUID ou CUID format
 * O sistema usa CUID para storeId (ex: cmn0b5hvi00001ysil7pokr52)
 */
function isValidStoreId(id: string): boolean {
    // UUID format (ex: a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11)
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(id)) return true;
    
    // CUID format (ex: cmn0b5hvi00001ysil7pokr52) - used by Prisma default
    const cuidRegex = /^c[a-z0-9]{24}$/;
    if (cuidRegex.test(id)) return true;
    
    return false;
}
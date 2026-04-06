import { Request, Response, NextFunction, RequestHandler } from 'express';
import { AuthenticatedRequest } from '../types/index.js';

/**
 * Middleware para verificar se o usuário é SUPER_ADMIN
 * Fonte de verdade para acesso a rotas administrativas globais
 * MID-9: Properly typed as Express RequestHandler
 */
export const requireSuperAdmin: RequestHandler = (req, res, next) => {
    const user = (req as AuthenticatedRequest).user;
    
    if (!user) {
        return res.status(401).json({
            success: false,
            error: 'Unauthorized. Please login.'
        });
    }
    
    if (user.role !== 'SUPER_ADMIN') {
        return res.status(403).json({
            success: false,
            error: 'Access denied. Super admin privileges required.',
            required: 'SUPER_ADMIN',
            current: user.role
        });
    }
    
    next();
}

/**
 * Helper para verificar se um usuário é SUPER_ADMIN
 * Útil para uso em controllers/services
 */
export function isSuperAdmin(user: any): boolean {
    return user && user.role === 'SUPER_ADMIN';
}

/**
 * Helper para verificar se um usuário é OWNER ou SUPER_ADMIN
 * Útil para operações de gestão de loja
 */
export function isOwnerOrSuperAdmin(user: any): boolean {
    return user && (user.role === 'OWNER' || user.role === 'SUPER_ADMIN');
}
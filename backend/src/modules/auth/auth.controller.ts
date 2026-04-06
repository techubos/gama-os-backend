import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { AuthService } from './auth.service.js';
import { AuditService } from '../../services/audit-service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { env } from '../../config/env.js';
import { prisma } from '../../config/database.js';

const getCookieSameSite = (): 'strict' | 'lax' | 'none' => {
    // 'strict' provides better security - cookie only sent on same-site requests
    // Note: 'lax' was used before for UX, changed to 'strict' for better security
    return 'strict';
};

const getCookieSecureFlag = (): boolean => {
    // FORCE_SECURE_COOKIES env var overrides for production deployments behind load balancers
    if (process.env.FORCE_SECURE_COOKIES === 'true') return true;
    // Em desenvolvimento (localhost HTTP), Secure=false é necessário para os cookies funcionarem
    // Em produção com HTTPS, usar Secure=true
    return env.NODE_ENV === 'production';
};

export class AuthController {
    /**
     * POST /auth/register
     * Cria loja + owner
     */
    static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await AuthService.register(req.body);

            // Audit log
            await AuditService.log({
                storeId: result.store.id,
                userId: result.user.id,
                action: 'STORE_REGISTERED',
                module: 'auth',
                recordId: result.store.id,
                recordType: 'Store',
                newData: { storeName: result.store.name, ownerEmail: result.user.email },
                ipAddress: req.ip,
                userAgent: req.get('user-agent'),
                riskLevel: 'MEDIUM',
            });

            res.cookie('accessToken', result.tokens.accessToken, {
                httpOnly: true,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                path: '/',
                maxAge: 15 * 60 * 1000, // 15m
            });

            res.cookie('refreshToken', result.tokens.refreshToken, {
                httpOnly: true,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                path: '/',
                maxAge: 7 * 24 * 60 * 60 * 1000, // 7d
            });

            res.status(201).json({
                success: true,
                data: {
                    user: result.user,
                    store: result.store,
                },
            });
        } catch (error) {
            next(error);
        }
    }

    /**
     * POST /auth/login
     */
    static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await AuthService.login({
                ...req.body,
                ipAddress: req.ip,
                userAgent: req.get('user-agent'),
            });

            // Audit log
            await AuditService.log({
                storeId: result.store.id,
                userId: result.user.id,
                action: 'USER_LOGIN',
                module: 'auth',
                recordId: result.user.id,
                recordType: 'User',
                ipAddress: req.ip,
                userAgent: req.get('user-agent'),
                riskLevel: 'LOW',
            });

            res.cookie('accessToken', result.tokens.accessToken, {
                httpOnly: true,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                path: '/',
                maxAge: 15 * 60 * 1000, // 15m
            });

            res.cookie('refreshToken', result.tokens.refreshToken, {
                httpOnly: true,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                path: '/',
                maxAge: 7 * 24 * 60 * 60 * 1000, // 7d
            });

            res.setHeader('x-access-token', result.tokens.accessToken);
            
            res.json({
                success: true,
                data: {
                    user: result.user,
                    store: result.store,
                    tokens: {
                        accessToken: result.tokens.accessToken,
                        refreshToken: result.tokens.refreshToken,
                    },
                },
            });
        } catch (error) {
            next(error);
        }
    }

    /**
     * POST /auth/refresh
     * Lê refreshToken do cookie httpOnly (NÃO do body)
     */
    static async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            // refreshToken vem APENAS do cookie httpOnly
            const refreshToken = req.cookies?.refreshToken;

            if (!refreshToken) {
                res.status(401).json({
                    success: false,
                    error: { code: 'UNAUTHORIZED', message: 'Refresh token not found' },
                });
                return;
            }

            const result = await AuthService.refresh(refreshToken);

            res.cookie('accessToken', result.tokens.accessToken, {
                httpOnly: true,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                path: '/',
                maxAge: 15 * 60 * 1000, // 15m
            });

            res.cookie('refreshToken', result.tokens.refreshToken, {
                httpOnly: true,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                path: '/',
                maxAge: 7 * 24 * 60 * 60 * 1000, // 7d
            });

            res.json({
                success: true,
                data: {
                    user: result.user,
                    store: result.store,
                },
            });
        } catch (error) {
            next(error);
        }
    }

    /**
     * POST /auth/logout
     * NÃO exige authenticate — funciona mesmo com token expirado
     */
    static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const accessToken = req.cookies?.accessToken;
            const refreshToken = req.cookies?.refreshToken;
            let userId: string | undefined;
            let jti: string | undefined;
            let storeId: string | undefined;

            // Extrair info do access token (best-effort, funciona mesmo expirado)
            if (accessToken) {
                const jwt = await import('jsonwebtoken');
                try {
                    const payload = jwt.default.verify(accessToken, env.JWT_SECRET) as any;
                    userId = payload.sub;
                    jti = payload.jti;
                    storeId = payload.storeId;
                } catch {
                    // Token inválido — não extrair info sem verificação de assinatura
                    // O logout via refreshToken ainda funciona (linhas abaixo)
                }
            }

            // Best-effort: revogar tokens
            if (userId && jti && storeId) {
                await AuthService.logout(userId, storeId, jti, refreshToken);
            } else if (refreshToken) {
                const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
                await prisma.refreshToken.updateMany({
                    where: { tokenHash },
                    data: { isRevoked: true },
                });
            }

            // Audit log (best-effort)
            if (userId && storeId) {
                await AuditService.log({
                    storeId,
                    userId,
                    action: 'USER_LOGOUT',
                    module: 'auth',
                    recordId: userId,
                    recordType: 'User',
                    ipAddress: req.ip,
                    userAgent: req.get('user-agent'),
                    riskLevel: 'LOW',
                });
            }

            // SEMPRE limpar cookies
            res.clearCookie('accessToken', { 
                path: '/', 
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite()
            });
            res.clearCookie('refreshToken', { 
                path: '/', 
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite()
            });

            res.json({
                success: true,
                data: { message: 'Logged out successfully' },
            });
        } catch (error) {
            res.clearCookie('accessToken', { 
                path: '/', 
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite()
            });
            res.clearCookie('refreshToken', { 
                path: '/', 
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite()
            });
            next(error);
        }
    }

    /**
     * GET /auth/me
     */
    static async me(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const user = await AuthService.me(authReq.user.sub, authReq.user.storeId);

            res.json({
                success: true,
                data: user,
            });
        } catch (error) {
            next(error);
        }
    }
}

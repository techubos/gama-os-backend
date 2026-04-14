import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { AuthService } from './auth.service.js';
import { AuditService } from '../../services/audit-service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { env } from '../../config/env.js';
import { prisma } from '../../config/database.js';
import { redis } from '../../config/redis.js';
import { generateCsrfTokenMiddleware, clearCsrfCookie } from '../../middleware/csrf.js';

const getCookieSameSite = (): 'strict' | 'lax' | 'none' => {
    // 'lax' é NECESSÁRIO para cross-origin requests (frontend:3000 -> api:3001)
    // 'strict' bloqueia TODOS requests cross-origin, quebrando a aplicação
    // A mitigação de CSRF é feita pelo middleware validateCsrfToken em métodos mutativos
    // Cookies de auth são httpOnly + Secure + CSRF token双重 proteção
    return 'lax';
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
                items: {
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

            // CSRF token - não httpOnly para JS poder ler e enviar no header
            const csrfToken = crypto.randomBytes(32).toString('hex');
            res.cookie('csrf_token', csrfToken, {
                httpOnly: false, // JS precisa ler para enviar no header
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 24 * 60 * 60 * 1000, // 24h
            });

            res.json({
                success: true,
                items: {
                    user: result.user,
                    store: result.store,
                    // Tokens são transmitidos via cookies httpOnly — NÃO expondo no body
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
                items: {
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
     * CORRIGIDO: Sempre revoga refresh token por hash + extrai jti do refresh para revoke no Redis
     * AUDIT: Sempre loga se possível (mesmo com tokens expirados)
     */
    static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const accessToken = req.cookies?.accessToken;
            const refreshToken = req.cookies?.refreshToken;

            // Extrair jti do access token (pode estar expirado)
            // Fazemos verify pois o jti está no payload (não depende de expiração)
            let accessJti: string | undefined;
            let userId: string | undefined;
            let storeId: string | undefined;

            if (accessToken) {
                try {
                    const jwt = await import('jsonwebtoken');
                    const payload = jwt.default.verify(accessToken, env.JWT_SECRET) as any;
                    accessJti = payload.jti;
                    userId = payload.sub;
                    storeId = payload.storeId;
                } catch {
                    // Access token expirado ou inválido — tentaremos extrair do refresh
                }
            }

            // Revogar refresh token E extrair jti do refresh para garantir revoke no Redis
            if (refreshToken) {
                const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

                // Tentar extrair jti do refresh token (mesmo se access expirou)
                // O jti é apenas base64 encoded, não depende de verificação de assinatura
                try {
                    const refreshParts = refreshToken.split('.');
                    if (refreshParts.length >= 2) {
                        const refreshPayload = JSON.parse(Buffer.from(refreshParts[1], 'base64').toString());
                        // Usar jti do refresh para revoke no Redis
                        if (refreshPayload.jti) {
                            await redis.setex(`revoked:${refreshPayload.jti}`, 15 * 60, '1');
                        }
                    }
                } catch {
                    // Se falhar extrair, usamos o accessJti se existir
                    if (accessJti) {
                        await redis.setex(`revoked:${accessJti}`, 15 * 60, '1');
                    }
                }

                // Sempre revogar refresh token no banco (funciona mesmo sem jti)
                await prisma.refreshToken.updateMany({
                    where: { tokenHash },
                    data: { isRevoked: true },
                });
            }

            // Também revoke access token no Redis se tivermos o jti
            if (accessJti) {
                await redis.setex(`revoked:${accessJti}`, 15 * 60, '1');
            }

            // Audit log — tentar extrair user info mesmo de tokens expirados
            if (!userId && refreshToken) {
                try {
                    const refreshParts = refreshToken.split('.');
                    if (refreshParts.length >= 2) {
                        const refreshPayload = JSON.parse(Buffer.from(refreshParts[1], 'base64').toString());
                        userId = refreshPayload.sub;
                        storeId = refreshPayload.storeId;
                    }
                } catch {
                    // Não foi possível extrair
                }
            }

            if (userId) {
                await AuditService.log({
                    storeId: storeId || 'unknown',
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
            // Limpar CSRF token no logout
            res.clearCookie('csrf_token', {
                path: '/',
                httpOnly: false,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict'
            });

            res.json({
                success: true,
                items: { message: 'Logged out successfully' },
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
            res.clearCookie('csrf_token', {
                path: '/',
                httpOnly: false,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict'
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
                items: user,
            });
        } catch (error) {
            next(error);
        }
    }

    /**
     * GET /auth/csrf-token
     * Gera CSRF token público para proteção extra no login.
     * Pode ser chamado antes do login para gerar token CSRF.
     */
    static async getCsrfToken(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const csrfToken = crypto.randomBytes(32).toString('hex');

            res.cookie('csrf_token', csrfToken, {
                httpOnly: false, // JS precisa ler para enviar no header
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict', // strict para máxima proteção CSRF no login
                maxAge: 24 * 60 * 60 * 1000, // 24h
                path: '/',
            });

            res.json({
                success: true,
                items: {
                    csrfToken, // Retorna também no body para consumo via JS
                },
            });
        } catch (error) {
            next(error);
        }
    }
}

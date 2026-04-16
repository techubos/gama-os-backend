import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service.js';
import { LGPDService } from './lgpd.service.js';
import { AuditService } from '../../services/audit-service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { env } from '../../config/env.js';
import { prisma } from '../../config/database.js';
import { redis } from '../../config/redis.js';
import { generateCsrfTokenMiddleware, clearCsrfCookie } from '../../middleware/csrf.js';
import { AppError } from '../../utils/errors.js';

const getCookieSameSite = (): 'strict' | 'lax' | 'none' => {
    // PRODUÇÃO: Retornar 'strict' para máxima proteção CSRF.
    // PROXY: Se frontend e API estão atrás do mesmo proxy (mesmo hostname), 'strict' funciona.
    // Se não houver proxy, considera-se same-site (ports são same-origin em muitos casos).
    // A mitigação de CSRF é feita pelo middleware validateCsrfToken em métodos mutativos.
    // Cookies de auth são httpOnly + Secure + CSRF token双重 proteção.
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

            // Refresh token cookie (httpOnly) - access token goes to memory via response body
            res.cookie('refreshToken', result.tokens.refreshToken, {
                httpOnly: true,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                path: '/',
                maxAge: 7 * 24 * 60 * 60 * 1000, // 7d
            });

            // CSRF token cookie (JS-readable)
            const csrfToken = crypto.randomBytes(32).toString('hex');
            res.cookie('csrf_token', csrfToken, {
                httpOnly: false,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                maxAge: 24 * 60 * 60 * 1000, // 24h
            });

            res.status(201).json({
                success: true,
                items: {
                    user: result.user,
                    store: result.store,
                    accessToken: result.tokens.accessToken, // Access token goes to memory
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

            // Refresh token cookie (httpOnly)
            res.cookie('refreshToken', result.tokens.refreshToken, {
                httpOnly: true,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                path: '/',
                maxAge: 7 * 24 * 60 * 60 * 1000, // 7d
            });

            // CSRF token cookie (JS-readable)
            const csrfToken = crypto.randomBytes(32).toString('hex');
            res.cookie('csrf_token', csrfToken, {
                httpOnly: false,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                maxAge: 24 * 60 * 60 * 1000, // 24h
            });

            res.json({
                success: true,
                items: { user: result.user, store: result.store, accessToken: result.tokens.accessToken },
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
            const refreshToken = req.cookies.refreshToken;
            if (!refreshToken) {
                res.status(401).json({
                    success: false,
                    error: { code: 'UNAUTHORIZED', message: 'No refresh token' },
                });
                return;
            }

            const result = await AuthService.refresh(refreshToken);

            // New refresh token cookie (critical for proper rotation)
            res.cookie('refreshToken', result.refreshToken, {
                httpOnly: true,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                path: '/',
                maxAge: 7 * 24 * 60 * 60 * 1000, // 7d
            });

            res.json({
                success: true,
                items: { accessToken: result.accessToken },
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
            const refreshToken = req.cookies.refreshToken;
            const accessToken = req.headers.authorization?.split(' ')[1];
            if (refreshToken) {
                await AuthService.logout(refreshToken, accessToken);
            }

            res.clearCookie('refreshToken', { path: '/' });
            res.clearCookie('csrf_token', { path: '/' });

            res.json({ success: true });
        } catch (error) {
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
     * GET /auth/stores — Lista lojas do usuário
     */
    static async getStores(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const stores = await AuthService.getUserStores(authReq.user.sub);
            res.json({ success: true, items: stores });
        } catch (error) {
            next(error);
        }
    }

    /**
     * POST /auth/switch-store — Trocar loja ativa
     */
    static async switchStore(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const { storeId } = req.body;
            const oldRefreshToken = req.cookies.refreshToken;

            const result = await AuthService.switchStore(authReq.user.sub, storeId, oldRefreshToken);

            // New refresh token cookie
            res.cookie('refreshToken', result.tokens.refreshToken, {
                httpOnly: true,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                path: '/',
                maxAge: 7 * 24 * 60 * 60 * 1000,
            });

            // New CSRF token cookie
            const csrfToken = crypto.randomBytes(32).toString('hex');
            res.cookie('csrf_token', csrfToken, {
                httpOnly: false,
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(),
                maxAge: 24 * 60 * 60 * 1000,
            });

            res.json({
                success: true,
                items: { user: result.user, store: result.store, accessToken: result.tokens.accessToken },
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
                secure: getCookieSecureFlag(),
                sameSite: getCookieSameSite(), // consistente com outros cookies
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

    /**
     * GET /auth/my-data
     * Exporta todos os dados do usuário (LGPD Art. 48)
     */
    static async getMyData(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = await LGPDService.exportUserData(authReq.user.sub, authReq.storeId);
            res.json({ success: true, items: data });
        } catch (error) {
            next(error);
        }
    }

    /**
     * DELETE /auth/my-data
     * Deleta a conta do usuário (LGPD Art. 17)
     * CRITICAL 2: Requires password re-authentication to prevent XSS/CSRF account deletion
     */
    static async deleteMyData(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const { password } = req.body;

            if (!password) {
                throw new AppError('Senha obrigatória para deletar conta', 400, 'PASSWORD_REQUIRED');
            }

            // Fetch user to verify password - QUERY_GUARD: use findFirst with storeId
            const user = await prisma.user.findFirst({
                where: { id: authReq.user.sub, storeId: authReq.storeId },
                select: { passwordHash: true },
            });

            if (!user) {
                throw new AppError('Usuário não encontrado', 404);
            }

            // CRITICAL 2: Verify password before deletion
            const passwordValid = await bcrypt.compare(password, user.passwordHash);
            if (!passwordValid) {
                throw new AppError('Senha incorreta', 401, 'INVALID_PASSWORD');
            }

            await LGPDService.deleteUserData(authReq.user.sub);

            const refreshToken = req.cookies.refreshToken;
            if (refreshToken) {
                await AuthService.logout(refreshToken);
            }

            res.clearCookie('refreshToken', { path: '/' });
            res.clearCookie('csrf_token', { path: '/' });

            res.json({ success: true, message: 'Conta deletada com sucesso.' });
        } catch (error) {
            next(error);
        }
    }
}

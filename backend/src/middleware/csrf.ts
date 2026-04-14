import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { logger } from '../config/logger.js';

/**
 * CSRF Protection Middleware
 *
 * Implementa Double-Submit Cookie Pattern:
 * 1. Token é gerado e armazenado em cookie (não httpOnly para JS poder ler)
 * 2. Cliente deve enviar o token no header X-CSRF-Token
 * 3. Middleware valida que cookie token === header token
 *
 * Vantagens:
 * - Não requer estado no servidor (stateless)
 * - Funciona com APIs REST
 * - Token é随机 a cada login
 */

const CSRF_COOKIE_NAME = 'csrf_token';
const CSRF_HEADER_NAME = 'x-csrf-token';
const CSRF_COOKIE_MAX_AGE = 24 * 60 * 60 * 1000; // 24 horas

/**
 * Gera um token CSRF de 256 bits (32 bytes = 64 hex chars)
 */
function generateCsrfToken(): string {
    return crypto.randomBytes(32).toString('hex');
}

/**
 * Middleware para gerar token CSRF automaticamente.
 * Deve ser usado DENTRO da chain de autenticação (depois do login).
 * O token é gerado uma única vez por sessão e armazenado em cookie.
 */
export const generateCsrfTokenMiddleware = (
    req: Request,
    res: Response,
    next: NextFunction
): void => {
    // Se já existe um token CSRF válido no cookie, não regerar
    const existingToken = req.cookies[CSRF_COOKIE_NAME];
    if (existingToken && typeof existingToken === 'string' && existingToken.length === 64) {
        // Token válido já existe
        next();
        return;
    }

    // Gerar novo token
    const token = generateCsrfToken();

    res.cookie(CSRF_COOKIE_NAME, token, {
        httpOnly: false, // JS PRECISA ler para enviar no header
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax', // LAX para permitir cross-origin em produção (cookie não é httpOnly)
        maxAge: CSRF_COOKIE_MAX_AGE,
        path: '/',
    });

    logger.debug('CSRF token generated', {
        path: req.path,
    });

    next();
};

/**
 * Middleware de validação CSRF para rotas mutativas.
 * Deve ser usado APÓS a autenticação (precisa do user no request).
 *
 * Valida:
 * - Cookie CSRF existe
 * - Header X-CSRF-Token existe
 * - Cookie === Header (double-submit)
 */
export const validateCsrfToken = (
    req: Request,
    res: Response,
    next: NextFunction
): void => {
    // Apenas métodos mutativos requerem validação CSRF
    const mutativeMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
    if (!mutativeMethods.includes(req.method)) {
        next();
        return;
    }

    // Skip para rotas públicas (já tem sua própria validação)
    // OBS: /api/auth/login é PÚBLICO — não tem CSRF porque não há cookie de sessão ainda
    // NÃO incluir /api/auth/reset-password POST aqui - precisa de proteção CSRF
    const publicPaths = [
        '/api/auth/register',
        '/api/auth/login',
        '/api/auth/forgot-password',
        '/api/auth/reset-password', // GET válido (apenas valida token), POST nãoIncluded
        '/api/public/',
        '/api/health',
    ];

    const isPublicPath = publicPaths.some(path => req.path.startsWith(path));
    if (isPublicPath) {
        next();
        return;
    }

    const cookieToken = req.cookies[CSRF_COOKIE_NAME];
    const headerToken = req.headers[CSRF_HEADER_NAME] as string | undefined;

    // Log para debugging (não expõe tokens)
    logger.debug('CSRF validation', {
        path: req.path,
        method: req.method,
        hasCookie: !!cookieToken,
        hasHeader: !!headerToken,
    });

    // Validar presença
    if (!cookieToken) {
        logger.warn('CSRF validation failed: missing cookie token', {
            path: req.path,
            ip: req.ip,
        });
        res.status(403).json({
            success: false,
            error: {
                code: 'CSRF_INVALID',
                message: 'CSRF token missing. Please refresh the page and try again.',
            },
        });
        return;
    }

    if (!headerToken) {
        logger.warn('CSRF validation failed: missing header token', {
            path: req.path,
            ip: req.ip,
        });
        res.status(403).json({
            success: false,
            error: {
                code: 'CSRF_INVALID',
                message: 'CSRF token missing. Please refresh the page and try again.',
            },
        });
        return;
    }

    // Validar formato do token do header
    if (typeof headerToken !== 'string' || headerToken.length !== 64) {
        logger.warn('CSRF validation failed: invalid header token format', {
            path: req.path,
            ip: req.ip,
        });
        res.status(403).json({
            success: false,
            error: {
                code: 'CSRF_INVALID',
                message: 'Invalid CSRF token format.',
            },
        });
        return;
    }

    // Validar match (timing-safe)
    if (!timingSafeEqual(cookieToken, headerToken)) {
        logger.warn('CSRF validation failed: token mismatch', {
            path: req.path,
            ip: req.ip,
            userAgent: req.headers['user-agent'],
        });
        res.status(403).json({
            success: false,
            error: {
                code: 'CSRF_INVALID',
                message: 'Invalid CSRF token.',
            },
        });
        return;
    }

    // Token válido
    next();
};

/**
 * Comparação timing-safe para evitar timing attacks
 */
function timingSafeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) {
        return false;
    }

    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);

    return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Helper para limpar cookie CSRF (usado no logout)
 */
export const clearCsrfCookie = (res: Response): void => {
    res.clearCookie(CSRF_COOKIE_NAME, {
        path: '/',
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
    });
};

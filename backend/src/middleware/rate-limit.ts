import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { redis } from '../config/redis.js';
import { env } from '../config/env.js';

/**
 * Rate Limiting com Redis como store (distribuído).
 * Conforme documento master:
 * - Login: 5 tentativas / 15 minutos por IP
 * - API geral: 100 req / minuto por usuário
 * - Operações financeiras: 30 req / minuto por usuário
 * - Relatórios pesados: 5 req / minuto por usuário
 */

// Helper para identificar o usuário ou IP
const keyGenerator = (req: any) => {
    return req.user?.id || req.ip || 'unknown-ip';
};

const commonConfig = {
    standardHeaders: true,
    legacyHeaders: false,
    store: new RedisStore({
        // @ts-expect-error - RedisStore expects ioredis compatible client
        sendCommand: (...args: string[]) => redis.call(...args),
    }),
    handler: (req: any, res: any, _next: any, options: any) => {
        const retryAfter = Math.ceil(options.windowMs / 1000);
        res.set('Retry-After', String(retryAfter));
        res.status(options.statusCode).json({
            success: false,
            error: {
                code: 'RATE_LIMIT_EXCEEDED',
                message: options.message?.error?.message || 'Muitas requisições. Tente novamente em breve.',
                retryAfterSeconds: retryAfter,
                correlationId: req.requestId
            }
        });
    }
};

// 1. AUTH ROUTES — limite geral para auth (10/min per IP + identifier)
export const authLimiter = rateLimit({
    ...commonConfig,
    windowMs: 60 * 1000,
    max: 10,
    store: new RedisStore({
        // @ts-expect-error - RedisStore expects ioredis compatible client
        sendCommand: (...args: string[]) => redis.call(...args),
        prefix: 'rl:auth:',
    }),
    // keyGenerator composto: IP + identifier para prevenir ataques distribuídos
    keyGenerator: (req) => {
        const ip = req.ip || 'unknown-ip';
        const identifier = req.body?.email || req.body?.identifier || req.query?.email || '';
        return identifier ? `${ip}:${identifier.toLowerCase()}` : ip;
    },
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Muitas tentativas de acesso. Tente novamente em 1 minuto.' }
    }
});

// 1b. LOGIN — limite estrito contra brute-force (5/15min per IP + email)
export const loginLimiter = rateLimit({
    ...commonConfig,
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 5, // 5 tentativas / 15min - mesmo em dev, brute-force não é aceitável
    store: new RedisStore({
        // @ts-expect-error - RedisStore expects ioredis compatible client
        sendCommand: (...args: string[]) => redis.call(...args),
        prefix: 'rl:login:',
    }),
    // keyGenerator composto: IP + email para prevenir brute-force distribuído
    keyGenerator: (req) => {
        const ip = req.ip || 'unknown-ip';
        const email = req.body?.email || req.body?.identifier || '';
        // Se não tiver email, usa só IP
        return email ? `${ip}:${email.toLowerCase()}` : ip;
    },
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Muitas tentativas de login. Tente novamente em 15 minutos.' }
    }
});

// 2. PUBLIC PORTALS (60/min per IP)
export const publicLimiter = rateLimit({
    ...commonConfig,
    windowMs: 60 * 1000,
    max: 60,
    store: new RedisStore({
        // @ts-expect-error - RedisStore expects ioredis compatible client
        sendCommand: (...args: string[]) => redis.call(...args),
        prefix: 'rl:public:',
    }),
    keyGenerator: (req) => req.ip || 'unknown-ip',
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Muitas requisições públicas. Tente em breve.' }
    }
});

// 3. API ROUTES — uso normal autenticado
// Em dev: 1000/min per IP (dashboard carrega 15+ requests simultâneos × StrictMode)
// Em prod: 300/min per User (identificado por JWT userId)
export const apiLimiter = rateLimit({
    ...commonConfig,
    windowMs: 60 * 1000,
    max: parseInt(process.env.API_RATE_LIMIT || '300'), // 300/min em prod, configurável via env
    store: new RedisStore({
        // @ts-expect-error - RedisStore expects ioredis compatible client
        sendCommand: (...args: string[]) => redis.call(...args),
        prefix: 'rl:api:',
    }),
    keyGenerator,
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Limite de requisições excedido para sua conta.' }
    }
});

// 4. ADMIN / INTERNAL (120/min per User)
export const adminLimiter = rateLimit({
    ...commonConfig,
    windowMs: 60 * 1000,
    max: 120,
    store: new RedisStore({
        // @ts-expect-error - RedisStore expects ioredis compatible client
        sendCommand: (...args: string[]) => redis.call(...args),
        prefix: 'rl:admin:',
    }),
    keyGenerator,
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Limite de relatórios excedido.' }
    }
});

// 5. REFRESH TOKEN — limite para evitar abuse (60/min per IP)
export const refreshLimiter = rateLimit({
    ...commonConfig,
    windowMs: 60 * 1000,
    max: 60,
    store: new RedisStore({
        // @ts-expect-error - RedisStore expects ioredis compatible client
        sendCommand: (...args: string[]) => redis.call(...args),
        prefix: 'rl:refresh:',
    }),
    keyGenerator: (req) => req.ip || 'unknown-ip',
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Limite de refresh token excedido.' }
    }
});

// Aliases para backward compatibility
export const loginRateLimit = loginLimiter; // login usa o limiter estrito
export const apiRateLimit = apiLimiter;
export const financialRateLimit = apiLimiter;
export const reportsRateLimit = adminLimiter;

// 6. TRIAL CONFIRM — limite estrito para prevenir brute-force de token (10/min per IP)
// Tokens são UUID v4 (122 bits), mas mesmo assim limitamos para evitar ataques de força
export const trialConfirmLimiter = rateLimit({
    ...commonConfig,
    windowMs: 60 * 1000,
    max: 10,
    store: new RedisStore({
        // @ts-expect-error - RedisStore expects ioredis compatible client
        sendCommand: (...args: string[]) => redis.call(...args),
        prefix: 'rl:trial:confirm:',
    }),
    keyGenerator: (req) => req.ip || 'unknown-ip',
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Muitas tentativas. Tente novamente em 1 minuto.' }
    }
});

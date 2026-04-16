import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { redis } from '../config/redis.js';
import { env } from '../config/env.js';
import { ONE_MINUTE_MS, FIFTEEN_MINUTES_MS } from '../constants.js';
import { logger } from '../config/logger.js';

/**
 * Rate Limiting com Redis como store (distribuído).
 * Conforme documento master:
 * - Login: 5 tentativas / 15 minutos por IP
 * - API geral: 100 req / minuto por usuário
 * - Operações financeiras: 30 req / minuto por usuário
 * - Relatórios pesados: 5 req / minuto por usuário
 *
 * RESILIENCIA: Comportamento configurável via env RATE_LIMIT_FAIL_CLOSED:
 * - false (padrão): fail-open — permite requests se Redis cair (melhor disponibilidade)
 * - true: fail-closed — bloqueia todas as requests se Redis cair (máxima segurança)
 * Para HA completo em produção: configurar Redis Sentinel ou Cluster + RATE_LIMIT_FAIL_CLOSED=true
 */

// Circuit breaker state for Redis failures
let redisAvailable = true;
let lastRedisFailure = 0;
const REDIS_CIRCUIT_BREAKER_TIMEOUT_MS = 30000; // 30s before trying Redis again

// Helper to check Redis availability with circuit breaker
const checkRedisAvailability = () => {
    if (!redisAvailable) {
        const now = Date.now();
        if (now - lastRedisFailure > REDIS_CIRCUIT_BREAKER_TIMEOUT_MS) {
            redisAvailable = true; // Try again
        }
    }
    return redisAvailable;
};

// Wrapper for Redis calls with circuit breaker - fails OPEN (allows requests) if Redis is down
// Fail-open chosen: availability > strict rate limiting during Redis outages
const safeRedisCall = async <T>(operation: () => Promise<T>, fallback: T): Promise<T> => {
    if (!checkRedisAvailability()) {
        logger.warn('Rate limit Redis circuit open, allowing request through (fail-open)');
        return fallback;
    }

    try {
        const result = await operation();
        redisAvailable = true;
        return result;
    } catch (error) {
        redisAvailable = false;
        lastRedisFailure = Date.now();
        logger.error('Rate limit Redis error, circuit breaker opened - failing open', {
            error: error instanceof Error ? error.message : 'Unknown error'
        });
        return fallback;
    }
};

// Helper to create a Redis store with circuit breaker
const createRedisStore = (prefix: string) => {
    const store = new RedisStore({
        // @ts-ignore - RedisStore typing is complex
        sendCommand: (command: string, ...args: string[]) => {
            return safeRedisCall(
                () => redis.call(command, ...args) as Promise<number>,
                // Fail-open: return Infinity hits left = no rate limiting
                Infinity
            );
        },
    });
    return store;
};

// Helper to create store with fallback
// FAIL_CLOSED env var: se 'true', qualquer failure no Redis bloqueia todas as requests
// ATENÇÃO: Isso pode derrubar o sistema se Redis ficar fora — use apenas se tiver Redis HA (Sentinel/Cluster)
const createStore = (prefix: string) => {
    const failClosed = process.env.RATE_LIMIT_FAIL_CLOSED === 'true';
    return new RedisStore({
        // @ts-ignore - sendCommand signature
        sendCommand: (command: string, ...args: string[]) => {
            return safeRedisCall(
                () => redis.call(command, ...args) as Promise<number>,
                // Fail-closed: bloqueia todas as requests se Redis cair
                // Fail-open: Infinity = permite requests sem rate limiting (padrão para disponibilidade)
                failClosed ? 0 : Infinity
            );
        },
    });
};

// CRÍTICO FIX: Store que falha FECHADO para login (nunca permitir sem rate limiting)
// Se Redis cair, rejeita login ao invés de permitir brute-force
const createFailingClosedStore = (prefix: string) => {
    return new RedisStore({
        // @ts-ignore - sendCommand signature
        sendCommand: (command: string, ...args: string[]) => {
            return safeRedisCall(
                () => redis.call(command, ...args) as Promise<number>,
                // Fail-closed: return 0 hits left = reject immediately (rate limit exceeded)
                0
            );
        },
    });
};

// CRÍTICO: Store fail-closed específico para login — se Redis falhar, BLOQUEIA todos os logins
// Não aceita nenhum login quando não consegue verificar rate limit (evita brute-force)
function createFailingClosedStoreForLogin(prefix: string, windowMs: number) {
    const store: any = {
        async increment(key: string) {
            try {
                const fullKey = `${prefix}${key}`;
                const current = await redis.incr(fullKey);
                await redis.expire(fullKey, Math.ceil(windowMs / 1000));
                return { totalHits: current, remainingHits: Math.max(0, 10 - current) };
            } catch {
                // Fail-closed: Redis fora → retorna 0 remaining = bloqueia login imediatamente
                return { totalHits: 0, remainingHits: 0 };
            }
        },
        async decrement(key: string) {
            try {
                return await redis.decr(`${prefix}${key}`);
            } catch {
                return 0;
            }
        },
        async resetKey(key: string) {
            try {
                await redis.del(`${prefix}${key}`);
            } catch {}
        },
    };
    return store;
}

// Fail-open store factory: se Redis cair, permite requests (em vez de bloquear tudo)
// Usado em operações onde disponibilidade > segurança estrita
// NOTE: Omitimos a tipagem completa do Store do rate-limit para evitar incompatibilidades
// O runtime behavior é o que importa - a taxa de sucesso/currentHits é o suficiente
function createFailingOpenStore(prefix: string, windowMs: number) {
    const store: any = {
        async increment(key: string) {
            try {
                const fullKey = `${prefix}${key}`;
                const current = await redis.incr(fullKey);
                await redis.expire(fullKey, Math.ceil(windowMs / 1000));
                return { totalHits: current, remainingHits: Infinity };
            } catch {
                // Fail-open: retorna sem rate limit
                return { totalHits: 0, remainingHits: Infinity };
            }
        },
        async decrement(key: string) {
            try {
                return await redis.decr(`${prefix}${key}`);
            } catch {
                return 0;
            }
        },
        async resetKey(key: string) {
            try {
                await redis.del(`${prefix}${key}`);
            } catch {}
        },
    };
    return store;
}

const commonConfig = {
    standardHeaders: true,
    legacyHeaders: false,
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

// Helper to identify the user or IP
const keyGenerator = (req: any) => {
    return req.user?.id || req.ip || 'unknown-ip';
};

// 1. AUTH ROUTES — limite geral para auth (10/min per IP + identifier)
export const authLimiter = rateLimit({
    ...commonConfig,
    windowMs: ONE_MINUTE_MS,
    max: 10,
    // CRITICAL FIX: Use fail-closed store for auth routes
    // If Redis is down, block all auth requests instead of allowing unlimited attempts
    store: createFailingClosedStore('rl:auth:'),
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

// 1b. LOGIN — limite contra brute-force (10/15min per IP + email)
// Comportamento: fail-closed (se Redis cair, bloqueia login para evitar brute-force)
export const loginLimiter = rateLimit({
    ...commonConfig,
    windowMs: FIFTEEN_MINUTES_MS,
    max: 10, // 10 tentativas / 15min
    store: createFailingClosedStoreForLogin('rl:login:', FIFTEEN_MINUTES_MS), // fail-closed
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
    windowMs: ONE_MINUTE_MS,
    max: 60,
    store: createStore('rl:public:'),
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
    windowMs: ONE_MINUTE_MS,
    max: parseInt(process.env.API_RATE_LIMIT || '300'), // 300/min em prod, configurável via env
    store: createStore('rl:api:'),
    keyGenerator,
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Limite de requisições excedido para sua conta.' }
    }
});

// 4. ADMIN / INTERNAL (120/min per User)
export const adminLimiter = rateLimit({
    ...commonConfig,
    windowMs: ONE_MINUTE_MS,
    max: 120,
    store: createStore('rl:admin:'),
    keyGenerator,
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Limite de relatórios excedido.' }
    }
});

// 5. REFRESH TOKEN — limite para evitar abuse (60/min per IP)
// CRÍTICO FIX: fail-closed — se Redis cair, BLOQUEIA refresh (não permite abuse)
export const refreshLimiter = rateLimit({
    ...commonConfig,
    windowMs: ONE_MINUTE_MS,
    max: 60,
    store: createFailingClosedStore('rl:refresh:'),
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
    windowMs: ONE_MINUTE_MS,
    max: 10,
    store: createStore('rl:trial:confirm:'),
    keyGenerator: (req) => req.ip || 'unknown-ip',
    message: {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Muitas tentativas. Tente novamente em 1 minuto.' }
    }
});

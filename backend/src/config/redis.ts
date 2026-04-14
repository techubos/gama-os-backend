import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';
import { REDIS_CONNECT_TIMEOUT_MS, REDIS_RETRY_DELAY_MULTIPLIER, REDIS_MAX_RETRY_DELAY_MS } from '../constants.js';

// Base Redis configuration shared by all connections
const baseRedisOptions = {
    maxRetriesPerRequest: 3,
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
    retryStrategy(times: number) {
        // Exponential backoff: 50ms, 100ms, 200ms... max 2s
        const delay = Math.min(times * 50, 2000);
        return delay;
    },
    enableReadyCheck: true,
};

// BullMQ requires maxRetriesPerRequest: null for blocking operations
const bullMqRedisOptions = {
    maxRetriesPerRequest: null,
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
    retryStrategy(times: number) {
        const delay = Math.min(times * 50, 2000);
        return delay;
    },
    enableReadyCheck: true,
};

// TODO (production): Configurar Redis Sentinel ou Cluster para HA
// Sem Sentinel/Cluster, Redis é SPOF - se cair, rate limiting fail-open protege disponibilidade
// Sentinel config example:
// { sentinels: [{ host: 'localhost', port: 26379 }], name: 'mymaster', password: 'xxx' }
// Cluster config example (sharding):
// { startupNodes: [{ host: 'localhost', port: 6379 }], clusterRetryStrategy: (times) => Math.min(times * 100, 3000) }

/**
 * Redis connection pool pattern for separation of concerns.
 * Each connection handle handles different operation types to avoid blocking.
 */

// Primary connection for general operations (auth state, counters)
export const redis = new Redis(env.REDIS_URL || 'redis://localhost:6379', baseRedisOptions);

// Dedicated connection for caching (micro-cache middleware)
export const redisCache = redis.duplicate();

// Dedicated connection for BullMQ queue operations
export const redisQueue = redis.duplicate();

// Dedicated connection for rate limiting (prevents queue/cache blocking rate-limit checks)
export const redisRateLimit = redis.duplicate();

redis.on('connect', () => {
    logger.info('Redis primary connected');
});

redis.on('error', (err) => {
    logger.error('Redis primary connection error', { error: err.message });
});

redis.on('close', () => {
    logger.warn('Redis primary connection closed');
});

// ─── Refresh Token Redis Operations ──────────────────────────────────────────

export async function setRefreshToken(tokenHash: string, data: {
    userId: string;
    storeId: string;
    createdAt: Date;
    lastUsedAt: Date;
    revoked: boolean;
    expiresAt: Date;
}, ttlSeconds: number): Promise<void> {
    await redis.set(`refresh:${tokenHash}`, JSON.stringify(data), 'EX', ttlSeconds);
}

export async function getRefreshToken(tokenHash: string): Promise<{
    userId: string;
    storeId: string;
    createdAt: Date;
    lastUsedAt: Date;
    revoked: boolean;
    expiresAt: Date;
} | null> {
    const data = await redis.get(`refresh:${tokenHash}`);
    if (!data) return null;
    try {
        return JSON.parse(data);
    } catch {
        logger.error('Failed to parse refresh token data from Redis', { tokenHash });
        return null;
    }
}

export async function revokeRefreshToken(tokenHash: string): Promise<void> {
    await redis.set(`refresh:${tokenHash}`, JSON.stringify({ revoked: true }), 'EX', 604800);
}

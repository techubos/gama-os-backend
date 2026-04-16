import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';
import { AuthenticatedRequest, JWTPayload } from '../types/index.js';
import { redis } from '../config/redis.js';
import { logger } from '../config/logger.js';

/**
 * Local cache for revoked tokens as fallback when Redis is unavailable.
 * Uses a bounded LRU-style Map to prevent unbounded memory growth.
 * SECURITY: fail-closed behavior when Redis is down.
 *
 * Bounded cache: max LOCAL_CACHE_MAX_SIZE entries (10k = 10k stores worst case)
 * When full, oldest entries are evicted to make room for new ones.
 */
const LOCAL_CACHE_MAX_SIZE = 10000; // Max 10k stores worst case
const LOCAL_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL for local cache entries

// LRU-style bounded cache: OrderedMap for O(1) insert/delete and eviction
class BoundedTokenCache {
    private cache = new Map<string, number>();
    private accessOrder: string[] = []; // Track LRU order

    set(key: string, expiry: number): void {
        const now = Date.now();

        // If key exists, update and move to end (most recently used)
        if (this.cache.has(key)) {
            this.cache.set(key, expiry);
            this.accessOrder = this.accessOrder.filter(k => k !== key);
            this.accessOrder.push(key);
            return;
        }

        // Evict oldest entries if at capacity (LRU eviction)
        while (this.cache.size >= LOCAL_CACHE_MAX_SIZE) {
            const oldest = this.accessOrder.shift();
            if (oldest) {
                this.cache.delete(oldest);
            }
        }

        // Add new entry
        this.cache.set(key, expiry);
        this.accessOrder.push(key);
    }

    get(key: string): number | undefined {
        const expiry = this.cache.get(key);
        if (!expiry) return undefined;

        // If expired, remove and return undefined
        if (Date.now() > expiry) {
            this.cache.delete(key);
            this.accessOrder = this.accessOrder.filter(k => k !== key);
            return undefined;
        }

        // Move to end (most recently used) for LRU
        this.accessOrder = this.accessOrder.filter(k => k !== key);
        this.accessOrder.push(key);
        return expiry;
    }

    has(key: string): boolean {
        return this.get(key) !== undefined;
    }

    // Cleanup expired entries (called periodically)
    cleanup(): void {
        const now = Date.now();
        const toDelete: string[] = [];
        for (const [key, expiry] of this.cache.entries()) {
            if (now > expiry) {
                toDelete.push(key);
            }
        }
        for (const key of toDelete) {
            this.cache.delete(key);
            this.accessOrder = this.accessOrder.filter(k => k !== key);
        }
    }

    get size(): number {
        return this.cache.size;
    }
}

const localRevokedTokens = new BoundedTokenCache();
const CLEANUP_INTERVAL_MS = 60 * 1000;

// Cleanup expired entries periodically (also trims if needed)
setInterval(() => {
    localRevokedTokens.cleanup();
}, CLEANUP_INTERVAL_MS);

export const authenticate = async (
    req: Request,
    _res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const authHeader = req.headers.authorization;
        let token: string | undefined;

        if (authHeader && authHeader.startsWith('Bearer ')) {
            token = authHeader.split(' ')[1];
        } else if (req.cookies && req.cookies.accessToken) {
            token = req.cookies.accessToken;
        }

        if (!token) {
            throw new UnauthorizedError('Access token required');
        }

        const payload = jwt.verify(token, env.JWT_SECRET) as JWTPayload;

        // Check local cache first (fast path, always available)
        const localExpiry = localRevokedTokens.get(payload.jti);
        if (localExpiry && Date.now() < localExpiry) {
            logger.warn('SECURITY: Revoked access token use attempt', { jti: payload.jti, userId: payload.sub });
            throw new UnauthorizedError('Token has been revoked');
        }

        // Verificar se o token foi revogado (logout) - with Redis fallback to local cache
        try {
            const isRevoked = await redis.get(`revoked:${payload.jti}`);
            if (isRevoked) {
                // Update local cache for future requests when Redis is down
                localRevokedTokens.set(payload.jti, Date.now() + LOCAL_CACHE_TTL_MS);
                logger.warn('SECURITY: Revoked access token use attempt', { jti: payload.jti, userId: payload.sub });
                throw new UnauthorizedError('Token has been revoked');
            }
        } catch (redisError) {
            // Redis unavailable - check local cache which has TTL-limited entries
            // For fail-closed security, if token not in local cache AND Redis is down,
            // we MUST deny the request to prevent revoked tokens from being accepted
            if (!(redisError instanceof UnauthorizedError)) {
                logger.error('Redis unavailable for token revocation check', {
                    error: redisError instanceof Error ? redisError.message : 'Unknown error',
                    jti: payload.jti
                });
                // CRITICAL: Fail-closed when Redis is unavailable and token not in local cache
                // This prevents auth bypass when Redis is down
                if (!localExpiry) {
                    throw new UnauthorizedError('Authentication service unavailable - please try again later');
                }
            }
        }

        // MID-10: Validate storeId is present and valid in JWT payload
        if (!payload.storeId || typeof payload.storeId !== 'string' || payload.storeId.trim() === '') {
            throw new UnauthorizedError('Invalid token: missing storeId');
        }

        (req as AuthenticatedRequest).user = payload;
        next();
    } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
            next(new UnauthorizedError('Token expired'));
        } else if (error instanceof jwt.JsonWebTokenError) {
            next(new UnauthorizedError('Invalid token'));
        } else {
            next(error);
        }
    }
};

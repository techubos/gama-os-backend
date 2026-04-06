import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';
import { AuthenticatedRequest, JWTPayload } from '../types/index.js';
import { redis } from '../config/redis.js';
import { logger } from '../config/logger.js';

/**
 * Local cache for revoked tokens as fallback when Redis is unavailable.
 * Uses a Map with TTL to auto-expire entries and prevent unbounded growth.
 * This provides fail-closed behavior for token revocation.
 */
const localRevokedTokens = new Map<string, number>();
const LOCAL_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL for local cache entries

// Cleanup expired entries periodically
const CLEANUP_INTERVAL_MS = 60 * 1000;
setInterval(() => {
    const now = Date.now();
    for (const [jti, expiry] of localRevokedTokens.entries()) {
        if (now > expiry) {
            localRevokedTokens.delete(jti);
        }
    }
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
            throw new UnauthorizedError('Token has been revoked');
        }

        // Verificar se o token foi revogado (logout) - with Redis fallback to local cache
        try {
            const isRevoked = await redis.get(`revoked:${payload.jti}`);
            if (isRevoked) {
                // Update local cache for future requests when Redis is down
                localRevokedTokens.set(payload.jti, Date.now() + LOCAL_CACHE_TTL_MS);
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

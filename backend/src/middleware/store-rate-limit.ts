import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';
import { logger } from '../config/logger.js';
import jwt from 'jsonwebtoken';

/**
 * LRU cache for decoded JWT tokens to avoid repeated synchronous jwt.decode()
 * which is CPU-heavy on every request.
 */
const decodedTokenCache = new Map<string, { storeId: string | undefined; expiry: number }>();
const DECODED_CACHE_TTL_MS = 60 * 1000; // 1 minute cache
const DECODED_CACHE_MAX_SIZE = 1000;

// Cleanup expired entries periodically
setInterval(() => {
    const now = Date.now();
    for (const [token, entry] of decodedTokenCache.entries()) {
        if (now > entry.expiry) {
            decodedTokenCache.delete(token);
        }
    }
    // Also enforce max size
    if (decodedTokenCache.size > DECODED_CACHE_MAX_SIZE) {
        const entriesToDelete = Array.from(decodedTokenCache.entries()).slice(0, 100);
        entriesToDelete.forEach(([token]) => decodedTokenCache.delete(token));
    }
}, DECODED_CACHE_TTL_MS);

function extractStoreId(req: Request): string | undefined {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split(' ')[1];
        try {
            // Check cache first
            const cached = decodedTokenCache.get(token);
            if (cached && Date.now() < cached.expiry) {
                return cached.storeId;
            }

            // Decode and cache result
            const decoded = jwt.decode(token) as any;
            const storeId = decoded?.storeId;
            decodedTokenCache.set(token, {
                storeId,
                expiry: Date.now() + DECODED_CACHE_TTL_MS,
            });
            return storeId;
        } catch (e) {
            // Ignore decode errors
        }
    }
    return undefined;
}

export const storeRateLimiter = rateLimit({
    windowMs: 10 * 1000, // 10 seconds
    max: process.env.NODE_ENV === 'development' ? 5000 : 100, // higher limit in dev
    skip: (req: Request) => req.path === '/system/health' || req.path === '/api/system/health' || req.path === '/system/metrics' || req.path === '/api/system/metrics',
    keyGenerator: (req: Request): string => {
        const storeId = (req as any).storeId || extractStoreId(req);
        return storeId || req.ip || 'unknown-ip';
    },
    handler: (req: Request, res: Response) => {
        const storeId = (req as any).storeId || extractStoreId(req) || 'ANONYMOUS';
        logger.warn('⚠️ RATE LIMIT EXCEEDED', {
            storeId,
            ip: req.ip,
            path: req.originalUrl
        });

        res.status(429).json({
            success: false,
            error: {
                message: 'Too many requests, please try again later.',
                code: 'RATE_LIMIT_EXCEEDED'
            }
        });
    },
    standardHeaders: true,
    legacyHeaders: false,
});


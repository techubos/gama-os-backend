import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';
import { logger } from '../config/logger.js';
import jwt from 'jsonwebtoken';

function extractStoreId(req: Request): string | undefined {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split(' ')[1];
        try {
            const decoded = jwt.decode(token) as any;
            if (decoded && decoded.storeId) {
                return decoded.storeId;
            }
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


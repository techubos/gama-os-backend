import { Request, Response, NextFunction } from 'express';
import { redisCache } from '../config/redis.js';
import { logger } from '../config/logger.js';

/**
 * Middleware simples de micro-cache (Stale-While-Revalidate pattern leve).
 * Ideal para endpoints de dashboard que sofrem muitas requisições simultâneas.
 *
 * OPTIMIZATION: Uses dedicated redisCache connection to avoid blocking
 * other Redis operations. JSON serialization is used but kept minimal
 * for the 5-second TTL use case.
 */
export const microCache = (ttlSeconds: number = 5) => {
    return async (req: Request, res: Response, next: NextFunction) => {
        // Apenas GET pode ser cacheado
        if (req.method !== 'GET') {
            return next();
        }

        // Chave única por URL, Query, Usuário E StoreId (Tenant Isolation completa)
        const userId = (req as any).user?.sub || 'anonymous';
        const storeId = (req as any).user?.storeId || 'nostore';
        const key = `cache:${storeId}:${userId}:${req.originalUrl}`;

        try {
            const cachedBody = await redisCache.get(key);
            if (cachedBody) {
                // Return cached response - parse once on hit
                res.setHeader('X-Cache', 'HIT');
                res.setHeader('X-Cache-TTL', ttlSeconds);
                try {
                    return res.json(JSON.parse(cachedBody));
                } catch {
                    // Corrupted cache data - treat as miss
                    logger.warn('Micro-cache corrupted data, treating as miss', { key });
                    await redisCache.del(key);
                }
            }

            // Sobrecrever res.json para capturar a resposta e salvar no Redis
            const originalJson = res.json;
            res.json = (body: any) => {
                if (res.statusCode === 200 && body != null) {
                    // Serialize once on miss, fire-and-forget storage
                    const serialized = JSON.stringify(body);
                    redisCache.setex(key, ttlSeconds, serialized).catch(err => {
                        logger.error('Error saving to micro-cache', { error: err.message, key });
                    });
                }
                res.setHeader('X-Cache', 'MISS');
                return originalJson.call(res, body);
            };

            next();
        } catch (error: any) {
            logger.error('Micro-cache error', { error: error.message });
            next();
        }
    };
};

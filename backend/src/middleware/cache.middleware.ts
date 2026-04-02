import { Request, Response, NextFunction } from 'express';
import { redis } from '../config/redis.js';
import { logger } from '../config/logger.js';

/**
 * Middleware simples de micro-cache (Stale-While-Revalidate pattern leve).
 * Ideal para endpoints de dashboard que sofrem muitas requisições simultâneas.
 */
export const microCache = (ttlSeconds: number = 5) => {
    return async (req: Request, res: Response, next: NextFunction) => {
        // Apenas GET pode ser cacheado
        if (req.method !== 'GET') {
            return next();
        }

        // Chave única por URL, Query e Usuário (Tenant Isolation)
        const userId = (req as any).user?.sub || 'anonymous';
        const key = `cache:${userId}:${req.originalUrl}`;

        try {
            const cachedBody = await redis.get(key);
            if (cachedBody) {
                // Return cached response
                res.setHeader('X-Cache', 'HIT');
                res.setHeader('X-Cache-TTL', ttlSeconds);
                return res.json(JSON.parse(cachedBody));
            }

            // Sobrecrever res.json para capturar a resposta e salvar no Redis
            const originalJson = res.json;
            res.json = (body: any) => {
                if (res.statusCode === 200) {
                    redis.setex(key, ttlSeconds, JSON.stringify(body)).catch(err => {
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

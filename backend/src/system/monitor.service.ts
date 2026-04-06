import { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger.js';
import { metricsService } from './metrics.service.js';
import { SLOW_REQUEST_THRESHOLD_MS } from '../constants.js';

/**
 * Middleware para monitorar performance e erros da API
 */
export const monitorMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();

    res.on('finish', () => {
        const duration = Date.now() - start;
        const statusCode = res.statusCode;
        const route = req.route ? req.route.path : req.path;
        const method = req.method;

        // Registrar métricas
        metricsService.recordRequest(duration, statusCode, route, method);

        // Alerta de API Lenta (> 500ms)
        if (duration > SLOW_REQUEST_THRESHOLD_MS) {
            logger.warn(`⚠️ SLOW API DETECTED`, {
                route,
                method,
                duration: `${duration}ms`,
                status: statusCode
            });
        }

        // Alerta de Erro de API (5xx)
        if (statusCode >= 500) {
            logger.error(`🚨 API ERROR DETECTED`, {
                route,
                method,
                status: statusCode,
                timestamp: new Date().toISOString()
            });
        }
    });

    next();
};

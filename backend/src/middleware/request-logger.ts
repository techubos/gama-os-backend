import { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger.js';
import { AuthenticatedRequest } from '../types/index.js';

/**
 * Extend Express Request type to include log helpers and requestId
 */
declare global {
    namespace Express {
        interface Request {
            requestId: string;
            log: {
                info: (message: string, meta?: any) => void;
                warn: (message: string, meta?: any) => void;
                error: (message: string, meta?: any) => void;
            };
        }
    }
}

/**
 * Sanitize user-controlled input for logging.
 * Removes newlines, control characters, and trims excessive length.
 */
function sanitizeForLog(value: string | undefined | null, maxLength = 500): string {
    if (!value) return 'unknown';
    // Remove newlines, carriage returns, tabs, and control characters
    const sanitized = value
        .replace(/[\r\n\t\x00-\x1F\x7F]/g, '')
        .trim();
    // Truncate if too long to prevent log injection
    return sanitized.substring(0, maxLength);
}

/**
 * Middleware para logar detalhes de cada requisição HTTP.
 * Captura método, path, status code, duração e metadados de usuário/loja.
 */
export const requestLogger = (req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    const { method, originalUrl, ip } = req;
    const userAgent = req.get('user-agent') || 'unknown';

    // Sanitize user-controlled inputs to prevent log injection
    const safeUrl = sanitizeForLog(originalUrl);
    const safeIp = sanitizeForLog(ip);
    const safeUserAgent = sanitizeForLog(userAgent);

    // Injetar helpers de log no objeto req
    req.log = {
        info: (message: string, meta?: any) => logger.info(message, { ...meta, requestId: req.requestId }),
        warn: (message: string, meta?: any) => logger.warn(message, { ...meta, requestId: req.requestId }),
        error: (message: string, meta?: any) => logger.error(message, { ...meta, requestId: req.requestId }),
    };

    // Ao finalizar a resposta, logamos os detalhes
    res.on('finish', () => {
        const durationMs = Date.now() - start;
        const statusCode = res.statusCode;

        // Extrair metadados se disponíveis (após middlewares de auth/tenant)
        const authReq = req as Partial<AuthenticatedRequest>;
        const userId = authReq.user?.sub || 'anonymous';
        const storeId = authReq.storeId || 'none';

        const logData = {
            method,
            path: safeUrl,
            statusCode,
            durationMs,
            userId,
            storeId,
            ip: safeIp,
            userAgent: safeUserAgent,
            requestId: req.requestId
        };

        if (statusCode >= 500) {
            logger.error(`Request Completed: ${method} ${safeUrl} - ${statusCode}`, logData);
        } else if (statusCode >= 400) {
            logger.warn(`Request Completed: ${method} ${safeUrl} - ${statusCode}`, logData);
        } else {
            logger.info(`Request Completed: ${method} ${safeUrl} - ${statusCode}`, logData);
        }
    });

    next();
};

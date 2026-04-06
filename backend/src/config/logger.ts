import winston from 'winston';
import { env } from './env.js';
import { AsyncLocalStorage } from 'async_hooks';
import { LOG_MAX_FILE_SIZE } from '../constants.js';

// Async store para rastrear o requestId atual ao longo da requisição
export const requestContext = new AsyncLocalStorage<{ requestId?: string }>();

const { combine, timestamp, printf, colorize, errors } = winston.format;

/**
 * Máscara dados sensíveis para evitar vazamento em logs (senhas, tokens, etc).
 */
export function maskSensitiveData(data: any): any {
    if (!data || typeof data !== 'object') return data;
    const masked = { ...data };
    const sensitiveKeys = ['password', 'token', 'accessToken', 'refreshToken', 'cookie', 'authorization', 'secret', 'passwordHash'];

    for (const key of Object.keys(masked)) {
        if (sensitiveKeys.some(sk => key.toLowerCase().includes(sk.toLowerCase()))) {
            masked[key] = '[MASKED]';
        } else if (typeof masked[key] === 'object' && masked[key] !== null) {
            masked[key] = maskSensitiveData(masked[key]);
        }
    }
    return masked;
}

const devFormat = printf(({ level, message, timestamp, ...meta }) => {
    const maskedMeta = maskSensitiveData(meta);
    const metaStr = Object.keys(maskedMeta).length ? `\n${JSON.stringify(maskedMeta, null, 2)}` : '';
    const store = requestContext.getStore();
    const reqId = store?.requestId ? `[${store.requestId}] ` : '';
    return `${timestamp} [${level}]: ${reqId}${message}${metaStr}`;
});

const prodFormat = printf(({ level, message, timestamp, ...meta }) => {
    const store = requestContext.getStore();
    return JSON.stringify({
        timestamp,
        level,
        requestId: store?.requestId,
        message,
        ...maskSensitiveData(meta),
    });
});

const loggerBase = winston.createLogger({
    level: env.LOG_LEVEL,
    format: combine(
        errors({ stack: true }),
        timestamp({ format: 'YYYY-MM-DD HH:mm:ss' })
    ),
    defaultMeta: { service: 'gamaos-api' },
    transports: [
        new winston.transports.Console({
            format: combine(
                env.NODE_ENV === 'development' ? colorize() : winston.format.uncolorize(),
                env.NODE_ENV === 'development' ? devFormat : prodFormat
            ),
        }),
    ],
});

// Em produção, adicionar transport para arquivo
if (env.NODE_ENV === 'production') {
    loggerBase.add(
        new winston.transports.File({
            filename: 'logs/error.log',
            level: 'error',
            maxsize: LOG_MAX_FILE_SIZE,
            maxFiles: 5,
        })
    );
    loggerBase.add(
        new winston.transports.File({
            filename: 'logs/combined.log',
            maxsize: LOG_MAX_FILE_SIZE,
            maxFiles: 10,
        })
    );
    // Arquivo dedicado para eventos de segurança
    loggerBase.add(
        new winston.transports.File({
            filename: 'logs/security.log',
            level: 'warn', // security events usam warn
            maxsize: LOG_MAX_FILE_SIZE,
            maxFiles: 20,
        })
    );
}

export const logger = loggerBase as typeof loggerBase & {
    security: (message: string, meta?: Record<string, unknown>) => void;
};

/**
 * Logger especializado para eventos de SEGURANÇA.
 * Usa nível WARN mas com prefixo [SECURITY] para fácil filtragem.
 * Este método existe para facilitar searching/alerting em produção.
 */
(loggerBase as any).security = (message: string, meta?: Record<string, unknown>) => {
    loggerBase.warn(`[SECURITY] ${message}`, { ...meta, _securityEvent: true });
};

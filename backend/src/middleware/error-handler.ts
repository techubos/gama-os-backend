import { Request, Response, NextFunction } from 'express';
import { AppError, ValidationError } from '../utils/errors.js';
import { logger } from '../config/logger.js';

/**
 * Global error handler.
 * Captura todos os erros e retorna resposta padronizada.
 */
export const errorHandler = (
    err: Error,
    _req: Request,
    res: Response,
    _next: NextFunction
): void => {
    // Erros operacionais (conhecidos)
    if (err instanceof AppError) {
        const response: Record<string, unknown> = {
            success: false,
            error: {
                code: err.code,
                message: err.message,
                correlationId: _req.requestId, // Injetado para rastreio no suporte (correlationId)
            },
        };

        // Se for ValidationError, incluir detalhes
        if (err instanceof ValidationError && err.details) {
            response.error = {
                ...(response.error as Record<string, unknown>),
                details: err.details,
            };
        }

        // Logar apenas se for erro de servidor ou risco
        if (err.statusCode >= 500) {
            logger.error('Server error', {
                message: err.message,
                code: err.code,
                stack: err.stack,
            });
        } else {
            logger.debug('Client error', {
                message: err.message,
                code: err.code,
                statusCode: err.statusCode,
            });
        }

        res.status(err.statusCode).json(response);
        return;
    }

    // Erros inesperados (bugs)
    logger.error('Unexpected error', {
        message: err.message,
        stack: err.stack,
        name: err.name,
    });

    res.status(500).json({
        success: false,
        error: {
            code: 'INTERNAL_ERROR',
            message: 'An unexpected error occurred',
            correlationId: _req.requestId,
        },
    });
};

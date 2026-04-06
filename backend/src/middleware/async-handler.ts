import { Request, Response, NextFunction, RequestHandler } from 'express';
import { AppError } from '../utils/errors.js';
import { logger } from '../config/logger.js';

/**
 * Async handler wrapper for Express routes
 * Catches promise rejections and forwards to error handler
 * 
 * Usage:
 * router.get('/', asyncHandler(async (req, res) => {
 *    const data = await someAsyncFunction();
 *    res.json(data);
 * }));
 */
export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<any>): RequestHandler {
    return (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
}

/**
 * Wrapper for async controller methods
 * Similar to asyncHandler but specifically for controller patterns that return void
 * 
 * Usage:
 * router.get('/', asyncControllerWrapper(Controller.method));
 */
export function asyncControllerWrapper(controllerMethod: (req: Request, res: Response) => Promise<void>): RequestHandler {
    return async (req, res, next) => {
        try {
            await controllerMethod(req, res);
        } catch (error) {
            // If it's already an AppError, let the error handler deal with it
            if (error instanceof AppError) {
                return next(error);
            }
            // For other errors, create a generic 500
            logger.error('[asyncControllerWrapper] Erro não tratado:', error);
            res.status(500).json({ 
                success: false, 
                error: 'Erro interno do servidor' 
            });
        }
    };
}
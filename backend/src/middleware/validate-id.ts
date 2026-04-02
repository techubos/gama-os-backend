import { Request, Response, NextFunction } from 'express';
import { isValidId } from '../utils/validation.utils.js';
import { AppError } from '../utils/errors.js';

/**
 * Middleware to validate that route ID parameters are in correct format (UUID or CUID)
 * Prevents injection attacks and malformed queries that cause 500 errors
 */
export function validateId(paramName: string = 'id') {
    return (req: Request, res: Response, next: NextFunction): void => {
        const id = req.params[paramName];

        if (!id || typeof id !== 'string') {
            next(new AppError(`Parâmetro ${paramName} não fornecido`, 400, 'MISSING_ID'));
            return;
        }

        if (!isValidId(id)) {
            next(new AppError(`ID inválido: ${paramName}`, 400, 'INVALID_ID'));
            return;
        }

        next();
    };
}

/**
 * Middleware to validate multiple ID parameters
 */
export function validateIds(paramNames: string[]) {
    return (req: Request, res: Response, next: NextFunction): void => {
        for (const paramName of paramNames) {
            const id = req.params[paramName];

            if (!id || typeof id !== 'string') {
                next(new AppError(`Parâmetro ${paramName} não fornecido`, 400, 'MISSING_ID'));
                return;
            }

            if (!isValidId(id)) {
                next(new AppError(`ID inválido: ${paramName}`, 400, 'INVALID_ID'));
                return;
            }
        }

        next();
    };
}

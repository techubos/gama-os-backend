import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { requestContext } from '../config/logger.js';

/**
 * Extend Express Request type to include requestId
 */
declare global {
    namespace Express {
        interface Request {
            requestId: string;
        }
    }
}

/**
 * Middleware para gerar e injetar um ID único por requisição.
 * Respeita X-Correlation-Id ou X-Request-Id enviados pelo frontend.
 */
export const requestIdMiddleware = (req: Request, _res: Response, next: NextFunction) => {
    // Busca ID existente ou gera um novo UUID
    const id = (req.headers['x-correlation-id'] as string) ||
        (req.headers['x-request-id'] as string) ||
        uuidv4();

    req.requestId = id;

    // Devolve o ID no header da resposta para o cliente referenciar
    _res.setHeader('X-Request-Id', id);

    // Propaga o contexto de forma assíncrona
    requestContext.run({ requestId: id }, () => {
        next();
    });
};

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';
import { AuthenticatedRequest, JWTPayload } from '../types/index.js';
import { redis } from '../config/redis.js';

export const authenticate = async (
    req: Request,
    _res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const authHeader = req.headers.authorization;
        let token: string | undefined;

        if (authHeader && authHeader.startsWith('Bearer ')) {
            token = authHeader.split(' ')[1];
        } else if (req.cookies && req.cookies.accessToken) {
            token = req.cookies.accessToken;
        }

        if (!token) {
            throw new UnauthorizedError('Access token required');
        }

        const payload = jwt.verify(token, env.JWT_SECRET) as JWTPayload;

        // Verificar se o token foi revogado (logout)
        const isRevoked = await redis.get(`revoked:${payload.jti}`);
        if (isRevoked) {
            throw new UnauthorizedError('Token has been revoked');
        }

        (req as AuthenticatedRequest).user = payload;
        next();
    } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
            next(new UnauthorizedError('Token expired'));
        } else if (error instanceof jwt.JsonWebTokenError) {
            next(new UnauthorizedError('Invalid token'));
        } else {
            next(error);
        }
    }
};

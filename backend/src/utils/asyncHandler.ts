import { Request, Response, NextFunction } from 'express';

export const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) => {
    return (req: Request, res: Response, next: NextFunction) => {
        Promise.resolve(fn(req, res, next)).catch((error) => {
            // Se o controller falhar, ele deve passar o erro adiante.
            // No caso das rotas de relatórios que estavam travando (silent hang),
            // isso garante que o erro chegue ao middleware de tratamento.
            next(error);
        });
    };
};

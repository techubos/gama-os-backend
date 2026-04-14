import { Request, Response, NextFunction } from 'express';
import { CashRegisterService } from './cash-register.service.js';
import { openCashRegisterSchema, closeCashRegisterSchema, addCashMovementSchema } from './cash-register.schemas.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { AppError } from '../../utils/errors.js';

export class CashRegisterController {
    static async listAll(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.storeId) {
                throw new AppError('StoreId required', 400, 'STORE_ID_REQUIRED');
            }
            const storeId = authReq.storeId;
            const registers = await CashRegisterService.listAll(storeId);
            res.json({ success: true, data: registers });
        } catch (error) {
            next(error);
        }
    }

    static async getInsights(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.storeId) {
                throw new AppError('StoreId required', 400, 'STORE_ID_REQUIRED');
            }
            const storeId = authReq.storeId;
            const insights = await CashRegisterService.getInsights(storeId);
            res.json({ success: true, data: insights });
        } catch (error) {
            next(error);
        }
    }

    static async getCurrent(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.storeId) {
                throw new AppError('StoreId required', 400, 'STORE_ID_REQUIRED');
            }
            const storeId = authReq.storeId;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const operatorId = authReq.user.sub;

            const current = await CashRegisterService.getCurrent(storeId, operatorId);

            res.json({
                success: true,
                data: current || null,
            });
        } catch (error) {
            next(error);
        }
    }

    static async getPendingWarnings(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.storeId) {
                throw new AppError('StoreId required', 400, 'STORE_ID_REQUIRED');
            }
            const storeId = authReq.storeId;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const operatorId = authReq.user.sub;

            const warnings = await CashRegisterService.getPendingWarnings(storeId, operatorId);

            res.json({
                success: true,
                data: warnings,
            });
        } catch (error) {
            next(error);
        }
    }

    static async open(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.storeId) {
                throw new AppError('StoreId required', 400, 'STORE_ID_REQUIRED');
            }
            const storeId = authReq.storeId;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const operatorId = authReq.user.sub;
            const input = openCashRegisterSchema.parse(req.body);

            const cashRegister = await CashRegisterService.open(storeId, operatorId, input);

            res.status(201).json({
                success: true,
                data: cashRegister,
            });
        } catch (error) {
            next(error);
        }
    }

    static async addMovement(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.storeId) {
                throw new AppError('StoreId required', 400, 'STORE_ID_REQUIRED');
            }
            const storeId = authReq.storeId;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const operatorId = authReq.user.sub;
            const input = addCashMovementSchema.parse(req.body);

            const movement = await CashRegisterService.addMovement(storeId, operatorId, input);

            res.status(201).json({
                success: true,
                data: movement,
            });
        } catch (error) {
            next(error);
        }
    }

    static async close(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.storeId) {
                throw new AppError('StoreId required', 400, 'STORE_ID_REQUIRED');
            }
            const storeId = authReq.storeId;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const operatorId = authReq.user.sub;
            const input = closeCashRegisterSchema.parse(req.body);

            const closed = await CashRegisterService.close(storeId, operatorId, input);

            res.json({
                success: true,
                data: closed,
            });
        } catch (error) {
            next(error);
        }
    }
}

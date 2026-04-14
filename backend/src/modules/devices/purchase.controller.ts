import { Request, Response, NextFunction } from 'express';
import { DevicePurchaseService } from './purchase.service.js';
import { createPurchaseSchema, listPurchasesSchema } from './purchase.schemas.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class DevicePurchaseController {
    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const input = createPurchaseSchema.parse(req.body);
            const result = await DevicePurchaseService.create(authReq.storeId!, authReq.user.sub, input);
            res.status(201).json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = listPurchasesSchema.parse(req.query);
            const result = await DevicePurchaseService.list(authReq.storeId!, input);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}

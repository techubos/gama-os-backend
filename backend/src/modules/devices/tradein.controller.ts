import { Request, Response, NextFunction } from 'express';
import { DeviceTradeInService } from './tradein.service.js';
import { createTradeInSchema, listTradeInsSchema } from './tradein.schemas.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class DeviceTradeInController {
    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = createTradeInSchema.parse(req.body);
            const result = await DeviceTradeInService.create(authReq.storeId!, input);
            res.status(201).json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = listTradeInsSchema.parse(req.query);
            const result = await DeviceTradeInService.list(authReq.storeId!, input);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}

import { Request, Response, NextFunction } from 'express';
import { StoreService } from './store.service.js';
import { logger } from '../../config/logger.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class StoreController {
    static async getSettings(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const settings = await StoreService.getSettings(storeId);
            return res.json({ success: true, data: settings });
        } catch (error) {
            next(error);
        }
    }

    static async updateSettings(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const settings = req.body;
            const updated = await StoreService.updateSettings(storeId, settings);
            return res.json({ success: true, data: updated.settings });
        } catch (error) {
            next(error);
        }
    }

    static async getLegalTerms(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const terms = await StoreService.getLegalTerms(storeId);
            return res.json({ success: true, data: terms });
        } catch (error) {
            next(error);
        }
    }

    static async getPaymentMethods(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const methods = await StoreService.getPaymentMethods(storeId);
            return res.json({ success: true, data: methods });
        } catch (error) {
            next(error);
        }
    }
}

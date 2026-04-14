import { Request, Response, NextFunction } from 'express';
import { StoreService } from './store.service.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class StoreController {
    static async getSettings(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const settings = await StoreService.getSettings(authReq.storeId!);
            return res.json({ success: true, data: settings });
        } catch (error) {
            next(error);
        }
    }

    static async updateSettings(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) {
                return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED' } });
            }
            const result = await StoreService.updateSettings(authReq.storeId!, req.body, authReq.user.sub);
            return res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async getLegalTerms(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const terms = await StoreService.getLegalTerms(authReq.storeId!);
            return res.json({ success: true, data: terms });
        } catch (error) {
            next(error);
        }
    }

    static async getPaymentMethods(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const methods = await StoreService.getPaymentMethods(authReq.storeId!);
            return res.json({ success: true, data: methods });
        } catch (error) {
            next(error);
        }
    }

    static async getStoreInfo(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const store = await StoreService.getStoreInfo(authReq.storeId!);
            return res.json({ success: true, data: store });
        } catch (error) {
            next(error);
        }
    }
}

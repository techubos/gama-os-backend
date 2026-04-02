import { Request, Response, NextFunction } from 'express';
import { DashboardService } from './dashboard.service.js';
import { TvModeEngine } from './tv-mode.engine.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class DashboardController {
    static async getSummary(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;
            const summary = await DashboardService.getSummary(storeId);

            res.json({
                success: true,
                data: summary
            });
        } catch (error) {
            next(error);
        }
    }

    static async getTvMode(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;

            const type = req.query.type as string || 'full';

            if (type === 'metrics') {
                const data = await TvModeEngine.getTvModeMetrics(storeId);
                res.json(data);
            } else {
                const data = await TvModeEngine.getTvModeData(storeId);
                res.json(data);
            }
        } catch (error) {
            next(error);
        }
    }
}

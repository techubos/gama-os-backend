import { Request, Response, NextFunction } from 'express';
import { pdvCalculateSchema } from './pdv.schemas.js';
import { PdvServiceV2 } from './pdv.service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { logger } from '../../config/logger.js';

export class PdvControllerV2 {
    static async calculate(req: Request, res: Response, next: NextFunction) {
        try {
            logger.debug(">>> PDV_V2 INPUT:", { body: req.body });

            const authReq = req as AuthenticatedRequest;
            const validated = pdvCalculateSchema.parse(req.body);

            logger.debug(">>> PDV_V2 VALIDATED");

            const result = await PdvServiceV2.calculate(authReq.storeId!, validated);

            logger.debug(">>> PDV_V2 RESULT:", { result });

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async test(req: Request, res: Response, next: NextFunction) {
        try {
            const payload = req.body;
            logger.debug(">>> PDV_V2 TEST INPUT", { payload });

            const validated = pdvCalculateSchema.parse(payload);
            logger.debug(">>> PDV_V2 TEST VALIDATED", { validated });

            // Simulamos uma storeId para o teste isolado
            const result = await PdvServiceV2.calculate('test-store-id', validated);
            logger.debug(">>> PDV_V2 TEST RESULT", { result });

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}

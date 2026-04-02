import { Request, Response, NextFunction } from 'express';
import { pdvCalculateSchema } from './pdv.schemas.js';
import { PdvServiceV2 } from './pdv.service.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class PdvControllerV2 {
    static async calculate(req: Request, res: Response, next: NextFunction) {
        try {
            console.log(">>> PDV_V2 INPUT:", JSON.stringify(req.body, null, 2));

            const authReq = req as AuthenticatedRequest;
            const validated = pdvCalculateSchema.parse(req.body);

            console.log(">>> PDV_V2 VALIDATED");

            const result = await PdvServiceV2.calculate(authReq.storeId!, validated);

            console.log(">>> PDV_V2 RESULT:", JSON.stringify(result, null, 2));

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async test(req: Request, res: Response, next: NextFunction) {
        try {
            const payload = req.body;
            console.log(">>> PDV_V2 TEST INPUT", JSON.stringify(payload, null, 2));

            const validated = pdvCalculateSchema.parse(payload);
            console.log(">>> PDV_V2 TEST VALIDATED", JSON.stringify(validated, null, 2));

            // Simulamos uma storeId para o teste isolado
            const result = await PdvServiceV2.calculate('test-store-id', validated);
            console.log(">>> PDV_V2 TEST RESULT", JSON.stringify(result, null, 2));

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}

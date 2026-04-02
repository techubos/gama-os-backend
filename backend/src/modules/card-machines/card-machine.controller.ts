import { Request, Response, NextFunction } from 'express';
import { CardMachineService } from './card-machine.service.js';
import { AuditService } from '../../services/audit-service.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class CardMachineController {
    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await CardMachineService.list(authReq.storeId!);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async getById(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const machine = await CardMachineService.getById(authReq.storeId!, req.params.id as string);
            res.json({ success: true, data: machine });
        } catch (error) {
            next(error);
        }
    }

    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const machine = await CardMachineService.create(authReq.storeId!, req.body);

            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user!.sub,
                action: 'CARD_MACHINE_CREATED',
                module: 'card_machines',
                recordId: machine.id,
                recordType: 'CardMachine',
                newData: machine,
            });

            res.status(201).json({ success: true, data: machine });
        } catch (error) {
            next(error);
        }
    }

    static async update(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const previous = await CardMachineService.getById(authReq.storeId!, req.params.id as string);
            const machine = await CardMachineService.update(authReq.storeId!, req.params.id as string, req.body);

            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user!.sub,
                action: 'CARD_MACHINE_UPDATED',
                module: 'card_machines',
                recordId: machine.id,
                recordType: 'CardMachine',
                previousData: previous,
                newData: machine,
            });

            res.json({ success: true, data: machine });
        } catch (error) {
            next(error);
        }
    }

    static async simulateFee(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const simulation = await CardMachineService.simulateFee(authReq.storeId!, req.body);
            res.json({ success: true, data: simulation });
        } catch (error) {
            next(error);
        }
    }

    static async simulateVolume(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const simulation = await CardMachineService.simulateVolume(authReq.storeId!, req.body);
            res.json({ success: true, data: simulation });
        } catch (error) {
            next(error);
        }
    }

    static async getInsights(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const insights = await CardMachineService.getInsights(authReq.storeId!);
            res.json({ success: true, data: insights });
        } catch (error) {
            next(error);
        }
    }

    static async getMachineStats(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const { startDate, endDate } = req.query;

            if (!startDate || !endDate) {
                res.status(400).json({ success: false, error: 'startDate and endDate are required' });
                return;
            }

            const stats = await CardMachineService.getMachineStats(
                authReq.storeId!,
                startDate as string,
                endDate as string
            );
            res.json({ success: true, data: stats });
        } catch (error) {
            next(error);
        }
    }

    static async getConciliation(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const { machineId, startDate, endDate, includeLegacy } = req.query;

            if (!startDate || !endDate) {
                res.status(400).json({ success: false, error: 'startDate and endDate are required' });
                return;
            }

            const conciliation = await CardMachineService.getConciliation(authReq.storeId!, {
                machineId: machineId as string | undefined,
                startDate: startDate as string,
                endDate: endDate as string,
                includeLegacy: includeLegacy === 'true'
            });
            res.json({ success: true, data: conciliation });
        } catch (error) {
            next(error);
        }
    }
}

import { Request, Response, NextFunction } from 'express';
import { TaskService } from './task.service.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class TaskController {
    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await TaskService.list(authReq.storeId!, req.query);
            res.json({ success: true, data: result });
        } catch (error) { next(error); }
    }

    static async getToday(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const result = await TaskService.getToday(authReq.storeId!, authReq.user.sub);
            res.json({ success: true, data: result });
        } catch (error) { next(error); }
    }

    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const result = await TaskService.create(authReq.storeId!, authReq.user.sub, req.body);
            res.status(201).json({ success: true, data: result });
        } catch (error) { next(error); }
    }

    static async updateStatus(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const { status } = req.body;
            const result = await TaskService.updateStatus(authReq.storeId!, req.params.id as string, status);
            res.json({ success: true, data: result });
        } catch (error) { next(error); }
    }

    static async delete(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            await TaskService.delete(authReq.storeId!, req.params.id as string);
            res.status(204).send();
        } catch (error) { next(error); }
    }
}

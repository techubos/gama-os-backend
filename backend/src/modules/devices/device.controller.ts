import { Request, Response, NextFunction } from 'express';
import { DeviceService } from './device.service.js';
import { createDeviceSchema, listDevicesSchema, updateDeviceSchema } from './device.schemas.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class DeviceController {
    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = createDeviceSchema.parse(req.body);
            const device = await DeviceService.create(authReq.storeId!, input);
            res.status(201).json({ success: true, data: device });
        } catch (error) {
            next(error);
        }
    }

    static async update(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = updateDeviceSchema.parse(req.body);
            const device = await DeviceService.update(authReq.storeId!, req.params.id as string, input);
            res.json({ success: true, data: device });
        } catch (error) {
            next(error);
        }
    }

    static async getById(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const device = await DeviceService.getById(authReq.storeId!, req.params.id as string);
            res.json({ success: true, data: device });
        } catch (error) {
            next(error);
        }
    }

    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const input = listDevicesSchema.parse(req.query);
            const result = await DeviceService.list(authReq.storeId!, input);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}

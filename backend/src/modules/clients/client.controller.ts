import { Request, Response, NextFunction } from 'express';
import { ClientService } from './client.service.js';
import { ClientHealthService } from '../../services/client-health.service.js';
import { AuditService } from '../../services/audit-service.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class ClientController {
    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await ClientService.list(authReq.storeId!, {
                page: Number(req.query.page) || 1,
                limit: Number(req.query.limit) || 20,
                search: req.query.search as string,
                status: (req.query.status as 'active' | 'inactive' | 'all') || 'all',
                sortBy: (req.query.sortBy as 'name' | 'createdAt' | 'updatedAt') || 'createdAt',
                sortOrder: (req.query.sortOrder as 'asc' | 'desc') || 'desc',
            });

            // CORRIGE MÉDIO 14: Usa spread para evitar tripla nestagem
            res.json({ success: true, ...result });
        } catch (error) {
            next(error);
        }
    }

    static async getStats(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const stats = await ClientService.getStats(authReq.storeId!);
            res.json({ success: true, data: stats });
        } catch (error) {
            next(error);
        }
    }

    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const client = await ClientService.create(authReq.storeId!, req.body);

            // Audit
            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'CLIENT_CREATED',
                module: 'clients',
                recordId: client.id,
                recordType: 'Client',
                newData: client,
            });

            res.status(201).json({ success: true, data: client });
        } catch (error) {
            next(error);
        }
    }

    static async getById(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const client = await ClientService.getById(authReq.storeId!, req.params.id as string);

            res.json({ success: true, data: client });
        } catch (error) {
            next(error);
        }
    }

    static async update(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;

            // Pegar dados antigos para audit
            const previous = await ClientService.getById(authReq.storeId!, req.params.id as string);

            const client = await ClientService.update(authReq.storeId!, req.params.id as string, req.body);

            // Audit
            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'CLIENT_UPDATED',
                module: 'clients',
                recordId: client.id,
                recordType: 'Client',
                previousData: previous,
                newData: client,
            });

            res.json({ success: true, data: client });
        } catch (error) {
            next(error);
        }
    }

    // ==========================================
    // SAÚDE DO CLIENTE (CRM)
    // ==========================================

    static async getAtRiskClients(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const minDays = req.query.minDays ? Number(req.query.minDays) : 0;
            
            const clients = await ClientHealthService.getAtRiskClients(authReq.storeId!, {
                minDaysInactive: minDays,
            });

            res.json({ success: true, data: clients });
        } catch (error) {
            next(error);
        }
    }

    static async reactivateClient(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const { note } = req.body || {};
            const clientId = req.params.id as string;

            const client = await ClientHealthService.reactivate(
                authReq.storeId!,
                clientId,
                authReq.user.sub,
                note
            );

            // Audit
            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'CLIENT_REACTIVATED',
                module: 'clients',
                recordId: client.id,
                recordType: 'Client',
                newData: { note },
            });

            res.json({ success: true, data: client });
        } catch (error) {
            next(error);
        }
    }

    static async recalculateAllClients(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;

            const result = await ClientHealthService.recalculateAll(authReq.storeId!);

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    // ==========================================
    // LGPD: DIREITO AO ESQUECIMENTO (Art. 17)
    // ==========================================

    static async anonymize(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const { id } = req.params as { id: string };
            const { reason } = req.body;

            if (!reason || typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 1000) {
                res.status(400).json({
                    success: false,
                    error: { code: 'INVALID_REASON', message: 'LGPD request requires a reason (min 10 characters)' },
                });
                return;
            }

            await ClientService.anonymize(authReq.storeId!, id, authReq.user.sub, reason);

            res.json({
                success: true,
                message: 'Client data has been anonymized according to LGPD Art. 17',
            });
        } catch (error) {
            next(error);
        }
    }

    // ==========================================
    // LGPD: PORTABILIDADE DE DADOS (Art. 18)
    // ==========================================

    static async exportClientData(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const { id } = req.params as { id: string };

            const data = await ClientService.exportClientData(authReq.storeId!, id, authReq.user.sub);

            res.json({
                success: true,
                data,
            });
        } catch (error) {
            next(error);
        }
    }
}

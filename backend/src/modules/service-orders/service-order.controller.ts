import { Request, Response, NextFunction } from 'express';
import { ServiceOrderService } from './service-order.service.js';
import { AuditService } from '../../services/audit-service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { AppError } from '../../utils/errors.js';


export class ServiceOrderController {
    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await ServiceOrderService.list(authReq.storeId!, {
                page: Number(req.query.page) || 1,
                limit: Number(req.query.limit) || 20,
                search: req.query.search as string,
                status: req.query.status as string,
                technicianId: req.query.technicianId as string,
                paymentStatus: req.query.paymentStatus as string,
                sortBy: (req.query.sortBy as 'osNumber' | 'createdAt' | 'updatedAt' | 'totalAmount') || 'createdAt',
                sortOrder: (req.query.sortOrder as 'asc' | 'desc') || 'desc',
            });

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const order = await ServiceOrderService.create(
                authReq.storeId!,
                authReq.user.sub,
                req.body
            );

            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'OS_CREATED',
                module: 'os',
                recordId: order.id,
                recordType: 'ServiceOrder',
                newData: { osNumber: order.osNumber, clientId: order.clientId },
            });

            res.status(201).json({ success: true, data: order });
        } catch (error) {
            next(error);
        }
    }

    static async getById(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const order = await ServiceOrderService.getById(authReq.storeId!, req.params.id as string);

            res.json({ success: true, data: order });
        } catch (error) {
            next(error);
        }
    }

    static async update(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const order = await ServiceOrderService.update(authReq.storeId!, req.params.id as string, authReq.user.sub, req.body);

            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'OS_UPDATED',
                module: 'os',
                recordId: order.id,
                recordType: 'ServiceOrder',
            });

            res.json({ success: true, data: order });
        } catch (error) {
            next(error);
        }
    }

    static async updateStatus(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const order = await ServiceOrderService.updateStatus(
                authReq.storeId!,
                req.params.id as string,
                authReq.user.sub,
                req.body
            );

            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'OS_STATUS_CHANGED',
                module: 'os',
                recordId: order.id,
                recordType: 'ServiceOrder',
                newData: { status: req.body.status },
                riskLevel: 'MEDIUM',
            });

            res.json({ success: true, data: order });
        } catch (error) {
            next(error);
        }
    }

    static async addPayment(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const result = await ServiceOrderService.addPayment(
                authReq.storeId!,
                req.params.id as string,
                authReq.user.sub,
                req.body
            );

            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'OS_PAYMENT_RECEIVED',
                module: 'os',
                recordId: result.payment.id,
                recordType: 'Payment',
                newData: {
                    amount: result.payment.amount,
                    method: result.payment.method,
                    netAmount: result.payment.netAmount,
                },
                riskLevel: 'HIGH',
                financialImpactCents: result.payment.amount,
            });

            res.status(201).json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async calculatePayment(req: Request, res: Response, next: NextFunction) {
        try {
            const storeId = (req as AuthenticatedRequest).storeId;
            if (!storeId) {
                throw new AppError('StoreId required', 400);
            }
            const result = await ServiceOrderService.calculatePayment(storeId, req.body);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async getNextNumber(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            // Peek sem incrementar — mostra o próximo número
            const seq = await (await import('../../config/database.js')).prisma.oSSequence.findUnique({
                where: { storeId: authReq.storeId! },
            });
            const nextNumber = (seq?.lastNumber || 0) + 1;

            res.json({ success: true, data: { nextNumber } });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Portal público — sem autenticação.
     */
    static async getPortal(req: Request, res: Response, next: NextFunction) {
        try {
            const order = await ServiceOrderService.getByPublicToken(req.params.token as string);
            res.json({ success: true, data: order });
        } catch (error) {
            next(error);
        }
    }

    static async getOperationalMetrics(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const metrics = await ServiceOrderService.getOperationalMetrics(authReq.storeId!);
            res.json({ success: true, data: metrics });
        } catch (error) {
            next(error);
        }
    }

    static async updateKanbanStatus(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const result = await ServiceOrderService.updateKanbanStatus(
                authReq.storeId!,
                req.params.id as string,
                authReq.user.sub,
                req.body.status,
                req.body.technicianId
            );

            AuditService.log({
                storeId: authReq.storeId!,
                userId: authReq.user.sub,
                action: 'OS_KANBAN_MOVED',
                module: 'os',
                recordId: result.id,
                recordType: 'ServiceOrder',
                newData: { status: req.body.status, technicianId: req.body.technicianId },
            });

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
    static async generatePortalToken(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const orderId = req.params.id as string;

            // Busca o publicToken já existente na OS (criado automaticamente pelo Prisma)
            const { prisma } = await import('../../config/database.js');
            const order = await prisma.serviceOrder.findFirst({
                where: { id: orderId, storeId: authReq.storeId! },
                select: { publicToken: true, osNumber: true },
            });

            if (!order) {
                res.status(404).json({ success: false, message: 'OS não encontrada' });
                return;
            }

            res.json({
                success: true,
                data: { token: order.publicToken, osNumber: order.osNumber }
            });
        } catch (error) {
            next(error);
        }
    }

    static async calculate(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const result = await ServiceOrderService.calculate(authReq.storeId!, authReq.user.sub, req.body);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    // ✅ PÚBLICO: Retorna OS por token do portal (usa Client.portalToken)
    static async getByPortalToken(req: Request, res: Response, next: NextFunction) {
        try {
            const token = req.params.token as string;
            const osId = req.params.id as string | undefined;

            if (!token) {
                res.status(400).json({ success: false, error: 'Token requerido' });
                return;
            }

            const result = await ServiceOrderService.getByPortalToken(osId || '', token);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}


import { Request, Response, NextFunction } from 'express';
import { SaleService } from './sale.service.js';
import { calculateSaleSchema } from './sale.schemas.js';
import { AuditService } from '../../services/audit-service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { ReportExportService } from '../reports_engine/services/report-export.service.js';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';

export class SaleController {
    static async create(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const sale = await SaleService.create(authReq.storeId!, req.body);

            // Auditoria já é feita dentro de SaleService.create() — removida duplicação

            res.status(201).json({ success: true, data: sale });
        } catch (error) {
            next(error);
        }
    }

    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await SaleService.list(authReq.storeId!, {
                page: Number(req.query.page) || 1,
                limit: Number(req.query.limit) || 20,
                startDate: req.query.startDate as string,
                endDate: req.query.endDate as string,
                status: (req.query.status as 'COMPLETED' | 'CANCELLED' | 'REFUNDED' | 'all') || 'all',
                sellerId: req.query.sellerId as string,
                type: req.query.type as 'PDV' | 'DEVICE' | 'MIXED',
                search: req.query.search as string,
                sortBy: req.query.sortBy as 'createdAt' | 'netAmount' | 'number',
                sortOrder: req.query.sortOrder as 'asc' | 'desc',
                paymentMethod: req.query.paymentMethod as any,
            });

            // CORRIGE MÉDIO 14: Não embaixoar result.data dentro de data novamente
            // Anterior: { success: true, data: { data: sales, pagination: {...} } }
            // Agora: { success: true, data: sales, pagination: {...} }
            res.json({ success: true, ...result });
        } catch (error) {
            next(error);
        }
    }

    static async cancel(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
            const { SaleCancellationService } = await import('./sale-cancellation.service.js');
            const sale = await SaleCancellationService.cancel(authReq.storeId!, req.params.id as string, authReq.user.sub);

            // TODO: Retirando log replicado, SaleCancellationService já cuida disso via Forensic Audit Interno

            res.json({ success: true, data: sale });
        } catch (error) {
            next(error);
        }
    }

    static async getById(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const sale = await SaleService.getById(authReq.storeId!, req.params.id as string);
            res.json({ success: true, data: sale });
        } catch (error) {
            next(error);
        }
    }

    static async exportPdf(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;

            const sales = await SaleService.exportList(storeId, req.query as any);
            const store = await prisma.store.findUnique({ where: { id: storeId } });

            const table = sales.map((sale: any) => ({
                number: sale.number,
                client: sale.client?.name || 'Consumidor final',
                total: (sale.netAmount / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }),
                status: sale.status,
                date: new Date(sale.createdAt).toLocaleDateString('pt-BR'),
            }));

            const data = {
                data: table,
                fields: ['number', 'client', 'total', 'status', 'date']
            };

            const pdfBuffer = await ReportExportService.generatePDF(
                'Relatório de Vendas de Aparelhos',
                data,
                'builder',
                req.query,
                store
            );

            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="vendas-aparelhos.pdf"`);
            res.send(pdfBuffer);
        } catch (error) {
            next(error);
        }
    }

    static async exportXlsx(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;

            const sales = await SaleService.exportList(storeId, req.query as any);

            const rows = sales.map((sale: any) => ({
                number: sale.number,
                client: sale.client?.name || 'Consumidor final',
                total: (sale.netAmount / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }),
                status: sale.status,
                date: new Date(sale.createdAt).toLocaleDateString('pt-BR'),
            }));

            const headers = [
                { key: 'number', label: 'Número' },
                { key: 'client', label: 'Cliente' },
                { key: 'total', label: 'Total (R$)' },
                { key: 'status', label: 'Status' },
                { key: 'date', label: 'Data' },
            ];

            const buffer = await ReportExportService.generateExcel('Vendas de Aparelhos', rows, headers);

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', 'attachment; filename="vendas-aparelhos.xlsx"');
            res.send(buffer);
        } catch (error) {
            next(error);
        }
    }

    static async calculate(req: Request, res: Response, next: NextFunction) {
        try {
            logger.debug("PDV CALCULATE INPUT", { body: req.body });

            const authReq = req as AuthenticatedRequest;
            const validated = calculateSaleSchema.parse(req.body);
            const result = await SaleService.calculate(authReq.storeId!, { ...validated, sellerId: validated.sellerId || authReq.user?.sub });

            logger.debug("PDV CALCULATE RESULT", { result });

            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }

    static async getTodayStats(req: Request, res: Response, next: NextFunction) {
        try {
            const authReq = req as AuthenticatedRequest;
            const result = await SaleService.getTodayStats(authReq.storeId!);
            res.json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    }
}

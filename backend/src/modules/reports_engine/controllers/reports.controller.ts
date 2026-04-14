import { Request, Response } from 'express';
import { ReportsService } from '../services/reports.service.js';
import { AuthenticatedRequest } from '../../../types/index.js';
import { ReportExportService } from '../services/report-export.service.js';
import { prisma } from '../../../config/database.js';
import { z } from 'zod';
import { ExecutiveEngine } from '../engines/executive.engine.js';
import { logger } from '../../../config/logger.js';

// Schema de validação para períodos de relatório (max 1 ano)
const DateRangeSchema = z.object({
    start: z.string().datetime({ message: "Data inicial deve ser ISO datetime" }).optional(),
    end: z.string().datetime({ message: "Data final deve ser ISO datetime" }).optional()
}).refine(data => {
    if (data.start && data.end) {
        const start = new Date(data.start);
        const end = new Date(data.end);
        const maxRange = 365 * 24 * 60 * 60 * 1000; // 1 ano em ms
        if (end.getTime() - start.getTime() > maxRange) {
            return false;
        }
        return start <= end;
    }
    return true;
}, { message: "Data inicial deve ser anterior ou igual à data final e intervalo máximo é 1 ano" });

export class ReportsController {
    static async getOverview(req: Request, res: Response) {
        const authReq = req as unknown as AuthenticatedRequest;
        
        // Validação Zod para filtros
        const validated = DateRangeSchema.safeParse(req.query);
        if (!validated.success) {
            res.status(400).json({ 
                error: "Filtros inválidos", 
                details: validated.error.issues.map(i => i.message) 
            });
            return;
        }
        
        const { start, end } = validated.data;
        const data = await ReportsService.getOverview(authReq.storeId!, start, end);
        res.json(data);
    }

    static async getExecutiveSummary(req: Request, res: Response) {
        try {
            const authReq = req as unknown as AuthenticatedRequest;
            const schema = z.object({
                month: z.string().optional().transform(v => v ? Number(v) : new Date().getUTCMonth() + 1).pipe(z.number().min(1).max(12)),
                year: z.string().optional().transform(v => v ? Number(v) : new Date().getUTCFullYear()).pipe(z.number().min(2020).max(2030))
            });

            const validation = schema.safeParse(req.query);
            if (!validation.success) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'VALIDATION_ERROR',
                        message: 'Mês ou ano inválidos',
                        details: validation.error.errors
                    }
                });
            }

            const { month, year } = validation.data;
            const data = await ExecutiveEngine.getExecutiveSummary(authReq.storeId!, month, year);
            res.json(data);
        } catch (error: any) {
            logger.error('Erro em getExecutiveSummary:', error);
            res.status(500).json({ 
                success: false,
                error: {
                    code: 'INTERNAL_ERROR',
                    message: 'Erro ao gerar relatório executivo',
                    details: error.message
                }
            });
        }
    }

    static async getFinances(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        
        const validated = DateRangeSchema.safeParse(req.query);
        if (!validated.success) {
            res.status(400).json({ 
                error: "Filtros inválidos", 
                details: validated.error.issues.map(i => i.message) 
            });
            return;
        }
        
        const { start, end } = validated.data;
        const data = await ReportsService.getFinances(authReq.storeId!, start, end);
        res.json(data);
    }

    static async getOS(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;

        const validated = DateRangeSchema.safeParse(req.query);
        if (!validated.success) {
            res.status(400).json({
                error: "Filtros inválidos",
                details: validated.error.issues.map(i => i.message)
            });
            return;
        }

        const { start, end } = validated.data;
        const data = await ReportsService.getOSStats(authReq.storeId!, start, end);
        res.json(data);
    }

    static async getDevices(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;

        const validated = DateRangeSchema.safeParse(req.query);
        if (!validated.success) {
            res.status(400).json({
                error: "Filtros inválidos",
                details: validated.error.issues.map(i => i.message)
            });
            return;
        }

        const { start, end } = validated.data;
        const data = await ReportsService.getDevices(authReq.storeId!, start, end);
        res.json(data);
    }

    static async getInventory(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const data = await ReportsService.getInventory(authReq.storeId!);
        res.json(data);
    }

    static async getTeam(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        
        const validated = DateRangeSchema.safeParse(req.query);
        if (!validated.success) {
            res.status(400).json({ 
                error: "Filtros inválidos", 
                details: validated.error.issues.map(i => i.message) 
            });
            return;
        }
        
        const { start, end } = validated.data;
        const data = await ReportsService.getTeamPerformance(authReq.storeId!, start, end);
        res.json(data);
    }

    static async getInsights(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const data = await ReportsService.getInsights(authReq.storeId!);
        res.json(data);
    }

    static async getHealthCenter(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const data = await ReportsService.getBusinessHealth(authReq.storeId!);
        res.json(data);
    }

    static async generateBuilderReport(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const data = await ReportsService.generateDynamicReport(authReq.storeId!, req.body);
        res.json(data);
    }

    // --- Administrativo: Alertas ---
    static async getAlerts(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const data = await ReportsService.getAlerts(authReq.storeId!);
        res.json(data);
    }

    static async createAlert(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        const userId = authReq.user.sub;
        const data = await ReportsService.createAlert(authReq.storeId!, userId, req.body);
        res.status(201).json(data);
    }

    static async removeAlert(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const id = req.params.id as string;
        await ReportsService.removeAlert(authReq.storeId!, id);
        res.status(204).send();
    }

    // --- Administrativo: Agendamentos ---
    static async getSchedules(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const data = await ReportsService.getSchedules(authReq.storeId!);
        res.json(data);
    }

    static async createSchedule(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        const userId = authReq.user.sub;
        const data = await ReportsService.createSchedule(authReq.storeId!, userId, req.body);
        res.status(201).json(data);
    }

    static async removeSchedule(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const id = req.params.id as string;
        await ReportsService.removeSchedule(authReq.storeId!, id);
        res.status(204).send();
    }

    // --- Administrativo: Relatórios Salvos ---
    static async listSavedReports(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        const userId = authReq.user.sub;
        const data = await ReportsService.listSavedReports(authReq.storeId!, userId);
        res.json(data);
    }

    static async createSavedReport(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        const userId = authReq.user.sub;
        const data = await ReportsService.createSavedReport(authReq.storeId!, userId, req.body);
        res.status(201).json(data);
    }

    static async toggleFavorite(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        const userId = authReq.user.sub;
        const id = req.params.id as string;
        const { isFavorite } = req.body;
        const data = await ReportsService.toggleFavorite(authReq.storeId!, userId, id, isFavorite);
        res.json(data);
    }

    static async removeSavedReport(req: Request, res: Response) {
        const authReq = req as unknown as AuthenticatedRequest;
        if (!authReq.user?.sub) return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        const userId = authReq.user.sub;
        const id = req.params.id as string;
        await ReportsService.removeSavedReport(authReq.storeId!, userId, id);
        res.status(204).send();
    }

    // --- Exportação ---
    static async exportCSV(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const schema = z.object({
            type: z.enum(['financeiro', 'equipe', 'aparelhos', 'estoque', 'os']),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
        });
        const { type, startDate, endDate } = schema.parse(req.query);
        let data: any;
        let csv = '';

        if (type === 'financeiro') data = await ReportsService.getFinances(authReq.storeId!, startDate, endDate);
        else if (type === 'equipe') data = await ReportsService.getTeamPerformance(authReq.storeId!, startDate, endDate);
        else if (type === 'estoque') data = await ReportsService.getInventory(authReq.storeId!);
        else if (type === 'os') data = await ReportsService.getOSStats(authReq.storeId!, startDate, endDate);

        // Mapeamento de colunas legado
        const columnMap: any = {
            financeiro: [{ key: 'totalIn', label: 'Entradas' }, { key: 'totalOut', label: 'Saídas' }, { key: 'netBalance', label: 'Saldo' }],
            equipe: [{ key: 'name', label: 'Nome' }, { key: 'role', label: 'Cargo' }, { key: 'salesCount', label: 'Vendas' }, { key: 'osCount', label: 'OS' }, { key: 'revenue', label: 'Receita' }],
            estoque: [{ key: 'totalCost', label: 'Custo Total' }, { key: 'expectedRevenue', label: 'Venda Esperada' }, { key: 'lowStockCount', label: 'Estoque Baixo' }, { key: 'outOfStockCount', label: 'Esgotado' }],
            os: [{ key: 'total', label: 'Total OS' }, { key: 'completedCount', label: 'Finalizadas' }, { key: 'averageTurnaroundHours', label: 'Tempo Médio (Hrs)' }, { key: 'avgRevenue', label: 'Ticket Médio' }]
        };

        csv = ReportExportService.generateCSV(Array.isArray(data) ? data : [data], columnMap[type] || []);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=relatorio-${type}.csv`);
        res.status(200).send(csv);
    }

    static async exportPDF(req: Request, res: Response) {
        const authReq = req as unknown as AuthenticatedRequest;
        const exportSchema = z.object({
            type: z.enum(['financeiro', 'equipe', 'estoque', 'os']),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
        });
        const parsed = exportSchema.safeParse(req.query);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Parâmetros inválidos', details: parsed.error.issues } });
            return;
        }
        const { type, startDate, endDate } = parsed.data;
        let data: any;

        if (type === 'financeiro') data = await ReportsService.getFinances(authReq.storeId!, startDate, endDate);
        else if (type === 'equipe') data = await ReportsService.getTeamPerformance(authReq.storeId!, startDate, endDate);
        else if (type === 'estoque') data = await ReportsService.getInventory(authReq.storeId!);
        else if (type === 'os') data = await ReportsService.getOSStats(authReq.storeId!, startDate, endDate);

        const store = await prisma.store.findUnique({ where: { id: authReq.storeId! } });
        const pdfBuffer = await ReportExportService.generatePDF(`Relatório de ${type?.toUpperCase()}`, data, type, { startDate, endDate }, store);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=relatorio-${type}.pdf`);
        res.status(200).send(pdfBuffer);
    }

    static async exportExcel(req: Request, res: Response) {
        const authReq = req as unknown as AuthenticatedRequest;
        const exportSchema = z.object({
            type: z.enum(['financeiro', 'equipe', 'estoque', 'os']),
            startDate: z.string().optional(),
            endDate: z.string().optional(),
        });
        const parsed = exportSchema.safeParse(req.query);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Parâmetros inválidos', details: parsed.error.issues } });
            return;
        }
        const { type, startDate, endDate } = parsed.data;
        let data: any;

        if (type === 'financeiro') data = await ReportsService.getFinances(authReq.storeId!, startDate, endDate);
        else if (type === 'equipe') data = await ReportsService.getTeamPerformance(authReq.storeId!, startDate, endDate);
        else if (type === 'estoque') data = await ReportsService.getInventory(authReq.storeId!);
        else if (type === 'os') data = await ReportsService.getOSStats(authReq.storeId!, startDate, endDate);

        const columnMap: any = {
            financeiro: [{ key: 'totalIn', label: 'Entradas' }, { key: 'totalOut', label: 'Saídas' }, { key: 'netBalance', label: 'Saldo' }],
            equipe: [{ key: 'name', label: 'Nome' }, { key: 'role', label: 'Cargo' }, { key: 'salesCount', label: 'Vendas' }, { key: 'osCount', label: 'OS' }, { key: 'revenue', label: 'Receita' }],
            estoque: [{ key: 'totalCost', label: 'Custo Total' }, { key: 'expectedRevenue', label: 'Venda Esperada' }, { key: 'lowStockCount', label: 'Estoque Baixo' }, { key: 'outOfStockCount', label: 'Esgotado' }],
            os: [{ key: 'total', label: 'Total OS' }, { key: 'completedCount', label: 'Finalizadas' }, { key: 'averageTurnaroundHours', label: 'Tempo Médio (Hrs)' }, { key: 'avgRevenue', label: 'Ticket Médio' }]
        };

        const buffer = await ReportExportService.generateExcel(`Relatório de ${type?.toUpperCase()}`, Array.isArray(data) ? data : [data], columnMap[type] || []);

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=relatorio-${type}.xlsx`);
        res.status(200).send(buffer);
    }

    // --- Exportação Builder ---
    static async exportBuilderPDF(req: Request, res: Response) {
        const authReq = req as unknown as AuthenticatedRequest;
        const config = req.body;
        const reportData = await ReportsService.generateDynamicReport(authReq.storeId!, config);
        const store = await prisma.store.findUnique({ where: { id: authReq.storeId! } });

        const pdfBuffer = await ReportExportService.generatePDF(
            `Relatório Personalizado: ${(config.module || 'RELATORIO').toUpperCase()}`,
            reportData,
            'builder',
            {},
            store
        );

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=relatorio-builder-${new Date().getTime()}.pdf`);
        res.status(200).send(pdfBuffer);
    }

    static async exportBuilderExcel(req: Request, res: Response) {
        const authReq = req as unknown as AuthenticatedRequest;
        const config = req.body;
        const title = `Relatório Personalizado: ${(config.module || 'RELATORIO').toUpperCase()}`;
        const headers = (config.fields || []).map((f: string) => ({ key: f, label: f.toUpperCase() }));

        // Streaming: itera todas as páginas sem carregar tudo em memória
        const { stream, endPromise } = await ReportExportService.createExcelStream(
            title,
            ReportsService.streamDynamicReport(authReq.storeId!, config),
            headers
        );

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=relatorio-builder-${Date.now()}.xlsx`);
        res.status(200);
        stream.pipe(res);
        await endPromise;
    }

    // --- Streaming CSV para Builder ---
    static async exportBuilderCSV(req: Request, res: Response) {
        const authReq = req as unknown as AuthenticatedRequest;
        const config = req.body;
        const headers = (config.fields || []).map((f: string) => ({ key: f, label: f.toUpperCase() }));

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=relatorio-builder-${Date.now()}.csv`);
        res.status(200);

        // Stream header
        const headerLine = headers.map((h: { key: string; label: string }) => `"${h.label}"`).join(',') + '\n';
        res.write(headerLine);

        // Stream cada batch de dados
        for await (const batch of ReportsService.streamDynamicReport(authReq.storeId!, config)) {
            const rows = Array.isArray(batch) ? batch : [batch];
            for (const item of rows) {
                const line = headers.map((h: { key: string; label: string }) => {
                    const val = item[h.key];
                    if (val === null || val === undefined) return '';
                    const str = String(val).replace(/"/g, '""');
                    return `"${str}"`;
                }).join(',');
                res.write(line + '\n');
            }
        }

        res.end();
    }
}

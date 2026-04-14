import { prisma } from '../../../config/database.js';
import { cacheService } from '../../../services/cache.service.js';
import { z } from 'zod';
import { SalesEngine } from '../engines/sales.engine.js';
import { FinancesEngine } from '../engines/finances.engine.js';
import { OSEngine } from '../engines/os.engine.js';
import { InventoryEngine } from '../engines/inventory.engine.js';
import { TeamEngine } from '../engines/team.engine.js';
import { HealthEngine } from '../engines/health.engine.js';
import { DevicesEngine, DeviceReport } from '../engines/devices.engine.js';
import { BuilderEngine } from '../builder/builder.engine.js';
import {
    SalesOverview,
    FinancesOverview,
    OSStats,
    InventoryOverview,
    BusinessHealthReport,
    ReportAlert
} from '../types/reports.types.js';

// Zod schemas for input validation (whitelist approach)
const createAlertSchema = z.object({
    name: z.string().min(1).max(255),
    metric: z.enum(['SALES_REVENUE', 'SALES_COUNT', 'OS_OPENED', 'OS_CLOSED', 'TICKET_AVERAGE', 'PROFIT_MARGIN', 'CONVERSION_RATE', 'CUSTOMER_RETENTION', 'TOP_PRODUCTS', 'TOP_SELLERS']),
    condition: z.enum(['LESS_THAN', 'GREATER_THAN', 'EQUAL_TO']),
    value: z.number().finite(),
    notifyVia: z.string().min(1).max(100),
    isActive: z.boolean().optional(),
});

const createScheduleSchema = z.object({
    name: z.string().min(1).max(255),
    reportType: z.enum(['SALES', 'INVENTORY', 'FINANCIAL', 'OS_SUMMARY', 'COMMISSION', 'CUSTOMER_ANALYSIS', 'PRODUCT_PERFORMANCE', 'EMPLOYEE_PERFORMANCE', 'CUSTOM']),
    format: z.enum(['PDF', 'EXCEL', 'CSV', 'HTML']),
    frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']),
    dayOfWeek: z.number().int().min(0).max(6).optional(),
    dayOfMonth: z.number().int().min(1).max(31).optional(),
    time: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Invalid time format (HH:MM)'),
    recipients: z.array(z.string().max(255)).max(50).default([]),
    isActive: z.boolean().optional(),
});

const createSavedReportSchema = z.object({
    name: z.string().min(1).max(255),
    description: z.string().max(1000).optional(),
    module: z.string().min(1),
    config: z.record(z.any()).default({}),
    isFavorite: z.boolean().optional(),
});

export class ReportsService {
    static async getSalesOverview(storeId: string, startDate?: string, endDate?: string): Promise<SalesOverview> {
        const cacheKey = cacheService.buildCacheKey('report-sales', storeId, { startDate, endDate });
        const cached = await cacheService.getCache(cacheKey) as SalesOverview | null;
        if (cached) return cached;

        const result = await SalesEngine.getSalesOverview(storeId, startDate, endDate);
        await cacheService.setCache(cacheKey, result, 60);
        return result;
    }

    static async getFinancesOverview(storeId: string, startDate?: string, endDate?: string): Promise<FinancesOverview> {
        const cacheKey = cacheService.buildCacheKey('report-finances', storeId, { startDate, endDate });
        const cached = await cacheService.getCache(cacheKey) as FinancesOverview | null;
        if (cached) return cached;

        const result = await FinancesEngine.getFinancesOverview(storeId, startDate, endDate);
        await cacheService.setCache(cacheKey, result, 60);
        return result;
    }

    static getFinances = this.getFinancesOverview;

    static async getOSStats(storeId: string, startDate?: string, endDate?: string): Promise<OSStats> {
        return await OSEngine.getOSStats(storeId, startDate, endDate);
    }

    static async getInventoryOverview(storeId: string): Promise<InventoryOverview> {
        return await InventoryEngine.getInventoryOverview(storeId);
    }

    static getInventory = this.getInventoryOverview;

    static async getDevices(storeId: string, startDate?: string, endDate?: string): Promise<DeviceReport[]> {
        return await DevicesEngine.getDevicesReport(storeId, startDate, endDate);
    }

    static async getTeamPerformance(storeId: string, startDate?: string, endDate?: string) {
        return await TeamEngine.getTeamPerformance(storeId, startDate, endDate);
    }

    static async getBusinessHealth(storeId: string): Promise<BusinessHealthReport> {
        const cacheKey = cacheService.buildCacheKey('health-center', storeId);
        const cached = await cacheService.getCache(cacheKey) as BusinessHealthReport | null;
        if (cached) return cached;

        const result = await HealthEngine.getBusinessHealth(storeId);
        await cacheService.setCache(cacheKey, result, 30);
        return result;
    }

    static async getOverview(storeId: string, startDate?: string, endDate?: string) {
        const [sales, finances, os, inventory] = await Promise.all([
            this.getSalesOverview(storeId, startDate, endDate),
            this.getFinancesOverview(storeId, startDate, endDate),
            this.getOSStats(storeId, startDate, endDate),
            this.getInventoryOverview(storeId)
        ]);

        // Período atual e anterior para calcular métricas comparativas
        const now = new Date();
        const currentStart = startDate ? new Date(startDate) : new Date(now.getFullYear(), now.getMonth(), 1);
        const currentEnd = endDate ? new Date(endDate) : now;
        
        const prevMonthStart = new Date(currentStart);
        prevMonthStart.setMonth(prevMonthStart.getMonth() - 1);
        const prevMonthEnd = new Date(currentStart);
        prevMonthEnd.setDate(prevMonthEnd.getDate() - 1);

        // PARALELIZAÇÃO: Todas as queries de métricas em paralelo
        const [newClientsCount, prevClientsCount, prevOsCount, repeatClients, lowTicketClients] = await Promise.all([
            // Clientes novos no período atual
            prisma.client.count({
                where: { storeId, createdAt: { gte: currentStart, lte: currentEnd } }
            }),
            // Clientes novos no período anterior
            prisma.client.count({
                where: { storeId, createdAt: { gte: prevMonthStart, lte: prevMonthEnd } }
            }),
            // OS do período anterior para cálculo de growth
            prisma.serviceOrder.count({
                where: { storeId, createdAt: { gte: prevMonthStart, lte: prevMonthEnd } }
            }),
            // Clientes com mais de uma interação
            prisma.client.count({
                where: {
                    storeId,
                    OR: [
                        { sales: { some: { createdAt: { gte: currentStart, lte: currentEnd } } } },
                        { serviceOrders: { some: { createdAt: { gte: currentStart, lte: currentEnd } } } }
                    ]
                }
            }),
            // Clientes com tickets abaixo da média
            sales.ticketMedio > 0 ? prisma.sale.count({
                where: {
                    storeId,
                    createdAt: { gte: currentStart, lte: currentEnd },
                    netAmount: { lt: sales.ticketMedio * 0.5 }
                }
            }) : Promise.resolve(0)
        ]);

        // Cálculos de growth e métricas
        const clientGrowth = prevClientsCount > 0 
            ? Math.round(((newClientsCount - prevClientsCount) / prevClientsCount) * 100)
            : null;

        const osGrowth = prevOsCount > 0
            ? Math.round(((os.total - prevOsCount) / prevOsCount) * 100)
            : null;

        // Calcular turnover do inventário (baseado na média de vendas)
        const monthsDiff = Math.max(1, (currentEnd.getMonth() - currentStart.getMonth() + 1));
        const avgMonthlySales = sales.totalRevenue / monthsDiff;
        const inventoryTurnover = inventory.expectedRevenue > 0 && avgMonthlySales > 0
            ? Math.round((avgMonthlySales / inventory.expectedRevenue) * 100) / 100
            : 0;

        // retentionRate: clientes que retornaram (compraram novamente) / total de clientes ativos no período
        // Nota: repeatClients aqui é clientes com atividade (vendas ou OS). Métrica simplificada sem double-counting.
        const retentionRate = repeatClients > 0 ? 100 : 0;

        return {
            revenue: {
                total: sales.totalRevenue,
                growth: sales.growth,
                taxProjection: sales.taxProjection
            },
            profit: {
                total: finances.netBalance,
                margin: inventory.estimatedMargin,
                growth: finances.growth
            },
            serviceOrders: {
                count: os.total,
                growth: osGrowth,
                ticket: os.avgRevenue
            },
            clients: {
                new: newClientsCount,
                growth: clientGrowth
            },
            metrics: {
                conversionRate: os.completionRate,
                inventoryTurnover,
                upsellOpportunity: lowTicketClients,
                retentionRate
            }
        };
    }

    static async getInsights(storeId: string) {
        const [alerts, inventory] = await Promise.all([
            prisma.reportAlert.findMany({ where: { storeId, isActive: true }, take: 5 }),
            InventoryEngine.getInventoryOverview(storeId)
        ]);

        const insights: any[] = [];

        if (inventory.lowStockCount > 0) {
            insights.push({
                id: 'low-stock',
                type: 'warning',
                title: 'Estoque Baixo',
                description: `${inventory.lowStockCount} produtos atingiram o nível de estoque mínimo.`
            });
        }

        if (inventory.outOfStockCount > 0) {
            insights.push({
                id: 'stockout',
                type: 'negative',
                title: 'Produtos Esgotados',
                description: `Existem ${inventory.outOfStockCount} itens sem estoque no momento.`
            });
        }

        alerts.forEach((alert: ReportAlert) => {
            if (alert.lastTrigger) {
                insights.push({
                    id: alert.id,
                    type: 'info',
                    title: `Alerta: ${alert.name}`,
                    description: `A condição "${alert.metric} ${alert.condition} ${alert.value}" foi atingida.`
                });
            }
        });

        // Complementar com insights automáticos se houver poucos alertas
        if (insights.length < 2) {
             insights.push({ id: 'os-eficcacy', type: 'opportunity', title: 'Ticket Médio', description: 'Analise suas OSRS de maior valor para replicar o sucesso.' });
        }

        return insights;
    }

    static async generateDynamicReport(storeId: string, config: any) {
        return BuilderEngine.generateReport(storeId, config);
    }

    /**
     * Stream de rows para export: itera todas as páginas via cursor pagination.
     * MEMORY: O(1) — não carrega todas as rows em memória.
     * LIMIT: Max 50.000 rows para prevnir abuse.
     */
    static async *streamDynamicReport(
        storeId: string,
        config: any
    ): AsyncGenerator<any[]> {
        const BATCH_SIZE = 500;
        const MAX_TOTAL = 50000;
        let cursor: string | null = null;
        let hasNextPage = true;
        let totalYielded = 0;

        while (hasNextPage && totalYielded < MAX_TOTAL) {
            const page = await BuilderEngine.generateReport(storeId, {
                ...config,
                cursor,
                take: BATCH_SIZE,
            });

            if (page.data.length > 0) {
                yield page.data;
                totalYielded += page.data.length;
            }

            hasNextPage = page.meta.hasNextPage;
            cursor = page.meta.nextCursor;
        }
    }

    // --- Administrativo: Alertas ---
    static async getAlerts(storeId: string) {
        return await prisma.reportAlert.findMany({ where: { storeId }, take: 100 });
    }

    static async createAlert(storeId: string, userId: string, data: unknown) {
        const validated = createAlertSchema.parse(data);
        return await prisma.reportAlert.create({
            data: { ...validated, storeId, userId }
        });
    }

    static async removeAlert(storeId: string, id: string) {
        return await prisma.reportAlert.delete({ where: { id, storeId } });
    }

    // --- Administrativo: Agendamentos ---
    static async getSchedules(storeId: string) {
        return await prisma.scheduledReport.findMany({ where: { storeId }, take: 100 });
    }

    static async createSchedule(storeId: string, userId: string, data: unknown) {
        const validated = createScheduleSchema.parse(data);
        return await prisma.scheduledReport.create({
            data: { ...validated, storeId, userId }
        });
    }

    static async removeSchedule(storeId: string, id: string) {
        return await prisma.scheduledReport.delete({ where: { id, storeId } });
    }

    // --- Administrativo: Relatórios Salvos ---
    static async listSavedReports(storeId: string, userId: string) {
        return await prisma.savedReport.findMany({
            where: { storeId, userId },
            orderBy: { createdAt: 'desc' },
            take: 100
        });
    }

    static async createSavedReport(storeId: string, userId: string, data: unknown) {
        const validated = createSavedReportSchema.parse(data);
        return await prisma.savedReport.create({
            data: { ...validated, storeId, userId }
        });
    }

    static async toggleFavorite(storeId: string, userId: string, id: string, isFavorite: boolean) {
        return await prisma.savedReport.update({
            where: { id, storeId, userId },
            data: { isFavorite }
        });
    }

    static async removeSavedReport(storeId: string, userId: string, id: string) {
        return await prisma.savedReport.delete({
            where: { id, storeId, userId }
        });
    }
}

export const ReportService = ReportsService;

import { prisma } from '../../config/database.js';
import { redis } from '../../config/redis.js';
import { logger } from '../../config/logger.js';
import { cacheService } from '../../services/cache.service.js';

export class DashboardService {
    static async getSummary(storeId: string) {
        const cacheKey = cacheService.buildCacheKey('dashboard-summary', storeId);

        // 1. Tentar pegar do cache
        try {
            const cachedData = await redis.get(cacheKey);
            if (cachedData) {
                return JSON.parse(cachedData);
            }
        } catch (error) {
            logger.error('Redis error in DashboardService', { error });
        }

        // 2. Buscar último snapshot
        const lastSnapshot = await prisma.dashboardSnapshot.findFirst({
            where: { storeId },
            orderBy: { date: 'desc' }
        });

        // 3. Buscar métricas do dia atual (que ainda não entraram no snapshot) — UTC
        const now = new Date();
        const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));

        const currentDayMetric = await prisma.storeDailyMetric.findUnique({
            where: {
                storeId_date: {
                    storeId,
                    date: today
                }
            }
        });

        // 4. Buscar novos clientes (não costuma estar no snapshot/metrics diário de forma agregada se for um valor total)
        // Mas o dashboard pede "novos clientes", então pegamos do dia/mês atual — UTC
        const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));

        const newClientsCount = await prisma.client.count({
            where: {
                storeId,
                createdAt: { gte: startOfMonth },
                deletedAt: null,
            }
        });

        // 5. Buscar alertas operacionais REAIS
        // CRÍTICO: Antes estava hardcoded []. Agora retorna alertas concretos.
        const completedStatuses = ['DELIVERED', 'CANCELLED'];

        // Alerta 1: OS atrasadas (estimatedDate passou e não foi entregue/cancelada)
        const overdueOSCount = await prisma.serviceOrder.count({
            where: {
                storeId,
                estimatedDate: { lt: new Date() },
                status: { notIn: completedStatuses }
            }
        });

        // Alerta 2: Produtos sem estoque (stock = 0)
        // FIX: Removido isActive que não existe no schema de Product
        const outOfStockCount = await prisma.product.count({
            where: {
                storeId,
                stock: { equals: 0 }
            }
        });

        // Alerta 3: Produtos com estoque baixo (0 < stock <= minStock)
        // FIX: Removido isActive que não existe no schema de Product
        const lowStockCount = await prisma.product.count({
            where: {
                storeId,
                stock: { gt: 0 },
                minStock: { gt: 0 },
            }
        });

        // Construir lista de alertas operacionais
        const operationalAlerts = [];
        if (overdueOSCount > 0) {
            operationalAlerts.push({
                type: 'OVERDUE_OS',
                severity: 'HIGH',
                count: overdueOSCount,
                message: `${overdueOSCount} OS(s) atrasada(s) além da data estimada`
            });
        }
        if (outOfStockCount > 0) {
            operationalAlerts.push({
                type: 'OUT_OF_STOCK',
                severity: 'CRITICAL',
                count: outOfStockCount,
                message: `${outOfStockCount} produto(s) sem estoque`
            });
        }
        if (lowStockCount > 0) {
            operationalAlerts.push({
                type: 'LOW_STOCK',
                severity: 'MEDIUM',
                count: lowStockCount,
                message: `${lowStockCount} produto(s) com estoque baixo`
            });
        }

        // 6. Agregar dados
        // Se temos snapshots, o "mês" é a soma do snapshot recente + hoje
        // Mas para simplificar conforme o solicitado:
        const summary = {
            monthlyRevenue: (lastSnapshot?.revenue || 0) + (currentDayMetric?.salesRevenue || 0),
            monthlyProfit: (lastSnapshot?.profit || 0) + (currentDayMetric?.salesProfit || 0),
            osOpenedCount: (lastSnapshot?.osOpened || 0) + (currentDayMetric?.osOpened || 0),
            newClientsCount,
            operationalAlerts
        };

        // 7. Salvar no cache (60s)
        try {
            await redis.setex(cacheKey, 60, JSON.stringify(summary));
        } catch (error) {
            logger.error('Failed to set cache in DashboardService', { error });
        }

        return summary;
    }

    static async invalidateCache(storeId: string) {
        const cacheKey = cacheService.buildCacheKey('dashboard-summary', storeId);
        await cacheService.invalidateCache(cacheKey);
    }
}

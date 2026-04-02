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

        // 3. Buscar métricas do dia atual (que ainda não entraram no snapshot)
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const currentDayMetric = await prisma.storeDailyMetric.findUnique({
            where: {
                storeId_date: {
                    storeId,
                    date: today
                }
            }
        });

        // 4. Buscar novos clientes (não costuma estar no snapshot/metrics diário de forma agregada se for um valor total)
        // Mas o dashboard pede "novos clientes", então pegamos do dia/mês atual
        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);

        const newClientsCount = await prisma.client.count({
            where: {
                storeId,
                createdAt: { gte: startOfMonth }
            }
        });

        // 5. Agregar dados
        // Se temos snapshots, o "mês" é a soma do snapshot recente + hoje
        // Mas para simplificar conforme o solicitado:
        const summary = {
            monthlyRevenue: (lastSnapshot?.revenue || 0) + (currentDayMetric?.salesRevenue || 0),
            monthlyProfit: (lastSnapshot?.profit || 0) + (currentDayMetric?.salesProfit || 0),
            osOpenedCount: (lastSnapshot?.osOpened || 0) + (currentDayMetric?.osOpened || 0),
            newClientsCount,
            operationalAlerts: [] // Implementar lógica de alertas se houver
        };

        // 6. Salvar no cache (60s)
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

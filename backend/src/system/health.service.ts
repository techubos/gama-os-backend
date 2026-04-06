import { DatabaseHealthService } from './database-health.service.js';
import { ApiHealthService } from './api-health.service.js';
import { metricsService } from './metrics.service.js';
import { prisma } from '../config/database.js';
import { logger } from '../config/logger.js';

export class HealthService {
    static async getSystemHealth() {
        const metrics = await metricsService.getMetrics();

        const store = await prisma.store.findFirst();
        const storeId = store?.id || '';

        const [database, api] = await Promise.all([
            DatabaseHealthService.check(storeId),
            ApiHealthService.check()
        ]);

        const dbResults = database.results || {};
        const dbLatencies = Object.values(dbResults).map((r: any) => parseInt(r.latency) || 0);
        const avgDbLatency = dbLatencies.length > 0 ? dbLatencies.reduce((a, b) => a + b, 0) / dbLatencies.length : 0;

        return {
            status: database.status === 'ok' && api.status === 'ok' ? "healthy" : "warning",
            databaseLatency: Math.round(avgDbLatency),
            apiLatencyAverage: metrics.averageResponseTime,
            slowQueries: metrics.slowQueriesCount,
            apiErrors: metrics.errors,
            uptime: process.uptime(),
            systemLoad: metricsService.getLoad(),
            timestamp: new Date().toISOString()
        };
    }
}

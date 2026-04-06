import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../../config/env.js';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { StoreDailyMetricService } from '../../services/store-daily-metric.service.js';
import { DashboardSnapshotService } from '../../services/dashboard-snapshot.service.js';
import { SystemEvents } from '../../events/event-bus.js';
import { logger } from '../../config/logger.js';

const connection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
});

export const metricWorker = new Worker('system-jobs', async (job) => {
    const data = job.data;

    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        switch (job.name) {
            case `metric:${SystemEvents.SALE_CREATED}`:
                await StoreDailyMetricService.recordSale(tx, data.storeId, data.netAmount, data.costAmount);
                await StoreDailyMetricService.recordTransaction(tx, data.storeId, 'IN', data.netAmount);
                break;

            case `metric:${SystemEvents.SALE_CANCELLED}`:
                await StoreDailyMetricService.recordSaleCancel(tx, data.storeId, data.netAmount, data.costAmount);
                await StoreDailyMetricService.recordTransaction(tx, data.storeId, 'IN', -data.netAmount);
                break;

            case `metric:${SystemEvents.SERVICE_ORDER_CREATED}`:
                await StoreDailyMetricService.recordOsOpened(tx, data.storeId);
                break;

            case `metric:${SystemEvents.SERVICE_ORDER_DELIVERED}`:
                await StoreDailyMetricService.recordOsClosed(tx, data.storeId);
                break;

            case `metric:${SystemEvents.FINANCIAL_TRANSACTION_CREATED}`:
                await StoreDailyMetricService.recordTransaction(tx, data.storeId, data.type, data.amount);
                break;
        }

        // Após atualizar métricas diárias, sincronizar o snapshot de Read Model
        await DashboardSnapshotService.syncSnapshot(tx as any, data.storeId, new Date());
    });
}, { connection: connection as any });

metricWorker.on('completed', job => {
    logger.info(`[MetricWorker] Job concluído com sucesso: ${job.id} (${job.name})`);
});
metricWorker.on('failed', (job, err) => {
    logger.error(`[MetricWorker] Falha no Job ${job?.id} (${job?.name}):`, { error: err.message, jobId: job?.id, jobName: job?.name });
});

import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../../config/env.js';
import { AuditService } from '../../services/audit-service.js';
import { SystemEvents } from '../../events/event-bus.js';

const connection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
});

export const auditWorker = new Worker('system-jobs', async (job) => {
    const data = job.data;

    switch (job.name) {
        case `audit:${SystemEvents.SALE_CREATED}`:
            await AuditService.log({
                storeId: data.storeId,
                userId: data.sellerId || 'system',
                module: 'PDV',
                action: 'SALE_CREATED_EVENT',
                recordId: data.saleId,
                recordType: 'Sale',
                newData: { amount: data.netAmount, itemsCount: data.items?.length },
                financialImpactCents: data.netAmount,
                riskLevel: 'LOW'
            });
            break;

        case `audit:${SystemEvents.SERVICE_ORDER_CREATED}`:
            await AuditService.log({
                storeId: data.storeId,
                userId: data.userId || 'system',
                module: 'POS_SERVICE',
                action: 'OS_CREATED_EVENT',
                recordId: data.osId,
                recordType: 'ServiceOrder',
                riskLevel: 'LOW'
            });
            break;

        case `audit:${SystemEvents.SALE_CANCELLED}`:
            await AuditService.log({
                storeId: data.storeId,
                userId: data.userId || 'system',
                module: 'PDV',
                action: 'SALE_CANCELLED_EVENT',
                recordId: data.saleId,
                recordType: 'Sale',
                financialImpactCents: data.netAmount,
                riskLevel: 'HIGH'
            });
            break;
    }
}, { connection: connection as any });

auditWorker.on('completed', job => {
    console.log(`[AuditWorker] Job concluído com sucesso: ${job.id} (${job.name})`);
});
auditWorker.on('failed', (job, err) => {
    console.error(`[AuditWorker] Falha no Job ${job?.id} (${job?.name}):`, err.message);
});

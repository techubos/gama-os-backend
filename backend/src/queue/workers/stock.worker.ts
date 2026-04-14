import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../../config/env.js';
import { prisma } from '../../config/database.js';
import { SystemEvents } from '../../events/event-bus.js';
import { logger } from '../../config/logger.js';

const connection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
});

export const stockWorker = new Worker('system-jobs', async (job) => {
    const data = job.data;

    switch (job.name) {
        case `stock:${SystemEvents.SALE_CREATED}`:
            // ✅ DISABLED: Now handled synchronously inside the Sale transaction for forensic integrity.
            // keeping the case to avoid errors with already queued jobs during transition.
            logger.debug(`[StockWorker] Skipping SALE_CREATED for job ${job.id} (now handled synchronously)`);
            break;

        case `stock:${SystemEvents.SALE_CANCELLED}`:
            if (!data.items || !Array.isArray(data.items)) return;

            // ✅ IDEMPOTENCY: Check if sale already cancelled (stockMovement ENTRY already created)
            // If entry movement exists, stock was already restored — skip to prevent double restoration
            if (data.saleId) {
                const existingEntry = await prisma.stockMovement.findFirst({
                    where: { referenceId: data.saleId, type: 'ENTRY' }
                });
                if (existingEntry) {
                    logger.debug(`[StockWorker] Sale ${data.saleId} already cancelled, skipping stock restoration`);
                    return;
                }
            }

            await prisma.$transaction(async (tx: any) => {
                for (const item of data.items) {
                    const isCustom = String(item.productId).startsWith('custom-');
                    if (isCustom) continue;

                    // ✅ CRITICAL: Lock row tenant-scoped (storeId) to prevent cross-tenant stock manipulation
                    await tx.$executeRaw`
                        SELECT 1 FROM "Product" WHERE id = ${item.productId} AND "storeId" = ${data.storeId} FOR UPDATE
                    `;

                    const product = await tx.product.findFirst({
                        where: { id: item.productId, storeId: data.storeId }
                    });
                    if (product && !product.isOnDemand) {
                        await tx.product.update({
                            where: { id: item.productId, storeId: data.storeId },
                            data: { stock: { increment: item.quantity } }
                        });
                    }
                }
            });
            break;
    }
}, { connection: connection as any });

stockWorker.on('completed', job => {
    logger.info(`[StockWorker] Job concluído com sucesso: ${job.id} (${job.name})`);
});
stockWorker.on('failed', (job, err) => {
    logger.error(`[StockWorker] Falha no Job ${job?.id} (${job?.name}):`, { error: err.message, jobId: job?.id, jobName: job?.name });
});

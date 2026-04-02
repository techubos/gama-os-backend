import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../../config/env.js';
import { prisma } from '../../config/database.js';
import { SystemEvents } from '../../events/event-bus.js';

const connection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
});

export const stockWorker = new Worker('system-jobs', async (job) => {
    const data = job.data;

    switch (job.name) {
        case `stock:${SystemEvents.SALE_CREATED}`:
            // ✅ DISABLED: Now handled synchronously inside the Sale transaction for forensic integrity.
            // keeping the case to avoid errors with already queued jobs during transition.
            console.log(`[StockWorker] Skipping SALE_CREATED for job ${job.id} (now handled synchronously)`);
            break;

        case `stock:${SystemEvents.SALE_CANCELLED}`:
            if (!data.items || !Array.isArray(data.items)) return;

            for (const item of data.items) {
                const isCustom = String(item.productId).startsWith('custom-');
                if (isCustom) continue;

                const product = await prisma.product.findUnique({ where: { id: item.productId } });
                if (product && !product.isOnDemand) {
                    await prisma.product.update({
                        where: { id: item.productId },
                        data: { stock: { increment: item.quantity } }
                    });
                }
            }
            break;
    }
}, { connection: connection as any });

stockWorker.on('completed', job => {
    console.log(`[StockWorker] Job concluído com sucesso: ${job.id} (${job.name})`);
});
stockWorker.on('failed', (job, err) => {
    console.error(`[StockWorker] Falha no Job ${job?.id} (${job?.name}):`, err.message);
});

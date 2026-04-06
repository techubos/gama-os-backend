import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../../config/env.js';
import { SystemEvents } from '../../events/event-bus.js';
import { logger } from '../../config/logger.js';

const connection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
});

export const notificationWorker = new Worker('system-jobs', async (job) => {
    const data = job.data;

    switch (job.name) {
        case `notification:${SystemEvents.SALE_CREATED}`:
            logger.info(`[NotificationWorker] Venda ${data.saleId} finalizada. Enviando notificações...`);
            // Aqui entraria a integração com WhatsApp/Email
            break;

        case `notification:${SystemEvents.SERVICE_ORDER_CREATED}`:
            logger.info(`[NotificationWorker] OS ${data.osId} criada. Notificando cliente...`);
            break;

        case `notification:${SystemEvents.SERVICE_ORDER_DELIVERED}`:
            logger.info(`[NotificationWorker] OS ${data.osId} entregue. Solicitando feedback...`);
            break;
    }
}, { connection: connection as any });

notificationWorker.on('completed', job => {
    logger.info(`[NotificationWorker] Job concluído: ${job.id}`);
});
notificationWorker.on('failed', (job, err) => {
    logger.error(`[NotificationWorker] Falha no Job ${job?.id}:`, { error: err.message, jobId: job?.id });
});

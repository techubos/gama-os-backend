import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../../config/env.js';
import { SystemEvents } from '../../events/event-bus.js';

const connection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
});

export const notificationWorker = new Worker('system-jobs', async (job) => {
    const data = job.data;

    switch (job.name) {
        case `notification:${SystemEvents.SALE_CREATED}`:
            console.log(`[NotificationWorker] Venda ${data.saleId} finalizada. Enviando notificações...`);
            // Aqui entraria a integração com WhatsApp/Email
            break;

        case `notification:${SystemEvents.SERVICE_ORDER_CREATED}`:
            console.log(`[NotificationWorker] OS ${data.osId} criada. Notificando cliente...`);
            break;

        case `notification:${SystemEvents.SERVICE_ORDER_DELIVERED}`:
            console.log(`[NotificationWorker] OS ${data.osId} entregue. Solicitando feedback...`);
            break;
    }
}, { connection: connection as any });

notificationWorker.on('completed', job => {
    console.log(`[NotificationWorker] Job concluído: ${job.id}`);
});
notificationWorker.on('failed', (job, err) => {
    console.error(`[NotificationWorker] Falha no Job ${job?.id}:`, err.message);
});

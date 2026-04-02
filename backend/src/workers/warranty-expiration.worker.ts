import { Worker } from "bullmq";
import { redisConnection } from "../lib/queue";
import { ExpirationEngine } from "../modules/warranty_engine/engines/expiration.engine";

/**
 * Worker para processamento de expiração de garantias
 */
const worker = new Worker(
    "warranty-expiration",
    async (job) => {
        console.log(`[WORKER] Iniciando job ${job.id}: ${job.name}`);

        try {
            // Processa expirações para todas as lojas (storeId = undefined)
            const count = await ExpirationEngine.processExpirations();

            console.log(`[WORKER] Job ${job.id} concluído. Garantias expiradas: ${count}`);
            return { processed: count };
        } catch (error) {
            console.error(`[WORKER] Erro no job ${job.id}:`, error);
            throw error;
        }
    },
    {
        connection: redisConnection as any,
        concurrency: 1 // Aumentar se necessário, mas 1 é seguro para operações de banco em lote
    }
);

worker.on('failed', (job, err) => {
    console.error(`[WORKER] Job ${job?.id} falhou: ${err.message}`);
});

console.log('[WORKER] Worker de expiração de garantias inicializado.');

export default worker;

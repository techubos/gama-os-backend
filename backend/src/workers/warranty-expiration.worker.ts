import { Worker } from "bullmq";
import { redisConnection } from "../lib/queue";
import { ExpirationEngine } from "../modules/warranty_engine/engines/expiration.engine";
import { logger } from "../config/logger.js";

/**
 * Worker para processamento de expiração de garantias
 */
const worker = new Worker(
    "warranty-expiration",
    async (job) => {
        logger.info(`[WORKER] Iniciando job ${job.id}: ${job.name}`);

        try {
            // Processa expirações para todas as lojas (storeId = undefined)
            const count = await ExpirationEngine.processExpirations();

            logger.info(`[WORKER] Job ${job.id} concluído. Garantias expiradas: ${count}`);
            return { processed: count };
        } catch (error) {
            logger.error(`[WORKER] Erro no job ${job.id}:`, error);
            throw error;
        }
    },
    {
        connection: redisConnection as any,
        concurrency: 1 // Aumentar se necessário, mas 1 é seguro para operações de banco em lote
    }
);

worker.on('failed', (job, err) => {
    logger.error(`[WORKER] Job ${job?.id} falhou: ${err.message}`);
});

logger.info('[WORKER] Worker de expiração de garantias inicializado.');

export default worker;

import { Worker } from "bullmq";
import { redisConnection } from "../lib/queue";
import { ExpirationEngine } from "../modules/warranty_engine/engines/expiration.engine";
import { logger } from "../config/logger.js";
import { prisma } from "../config/database.js";

/**
 * Worker para processamento de expiração de garantias
 * SECURITY: Processa loja por loja para garantir isolamento de tenant
 */
const worker = new Worker(
    "warranty-expiration",
    async (job) => {
        logger.info(`[WORKER] Iniciando job ${job.id}: ${job.name}`);

        try {
            // SECURITY: Buscar todas as lojas ativas e processar cada uma com storeId obrigatório
            const stores = await prisma.store.findMany({
                where: { isActive: true },
                select: { id: true }
            });

            let totalCount = 0;
            for (const store of stores) {
                const count = await ExpirationEngine.processExpirations(store.id);
                totalCount += count;
            }

            logger.info(`[WORKER] Job ${job.id} concluído. Garantias expiradas: ${totalCount} em ${stores.length} lojas`);
            return { processed: totalCount, stores: stores.length };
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

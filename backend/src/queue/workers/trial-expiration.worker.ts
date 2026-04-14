import { Worker } from "bullmq";
import { redisConnection } from "../../lib/queue";
import { prisma } from "../../config/database";
import { TrialStatus } from "../../types/trial";
import { logger } from "../../config/logger";

/**
 * Worker para expiração de trials
 * Executa diariamente para marcar trials vencidos como EXPIRED
 *
 * Usa SELECT FOR UPDATE SKIP LOCKED para evitar processamento duplicado
 * em ambientes com multi-instância (horizontal scaling).
 */
const worker = new Worker(
    "trial-expiration",
    async (job) => {
        logger.info(`[WORKER] Iniciando job ${job.id}: expiração de trials`);

        try {
            const now = new Date();

            // Busca trials ativos onde trialEndsAt já passou com lock distribuído
            // FOR UPDATE SKIP LOCKED: ignora linhas já bloqueadas por outro worker
            const expiredTrials = await prisma.$queryRaw<Array<{
                id: string;
                storeId: string;
                email: string;
                trialEndsAt: Date;
            }>>`
                SELECT id, "storeId", email, "trialEndsAt"
                FROM "TrialLead"
                WHERE "trialStatus" = ${TrialStatus.ACTIVE}
                AND "trialEndsAt" < ${now}
                FOR UPDATE SKIP LOCKED
            `;

            if (expiredTrials.length === 0) {
                logger.info(`[WORKER] Nenhum trial para expirar`);
                return { processed: 0 };
            }

            const trialIds = expiredTrials.map((t: any) => t.id);
            const storeIds = expiredTrials.map((t: any) => t.storeId);

            // Atualiza todos para EXPIRED em uma transação atômica
            await prisma.$transaction([
                // Atualiza TrialLeads
                prisma.trialLead.updateMany({
                    where: {
                        id: { in: trialIds },
                    },
                    data: {
                        trialStatus: TrialStatus.EXPIRED,
                    },
                }),
                // Atualiza Stores
                prisma.store.updateMany({
                    where: {
                        id: { in: storeIds },
                    },
                    data: {
                        trialStatus: TrialStatus.EXPIRED,
                    },
                }),
            ]);

            logger.info(`[WORKER] ${expiredTrials.length} trials expirados`, {
                storeIds,
            });

            return { processed: expiredTrials.length };
        } catch (error) {
            logger.error(`[WORKER] Erro no job ${job.id}:`, error);
            throw error;
        }
    },
    {
        connection: redisConnection as any,
        concurrency: 1,
    }
);

worker.on('failed', (job, err) => {
    logger.error(`[WORKER] Job ${job?.id} falhou: ${err.message}`);
});

logger.info('[WORKER] Worker de expiração de trials inicializado.');

export { worker as trialExpirationWorker };
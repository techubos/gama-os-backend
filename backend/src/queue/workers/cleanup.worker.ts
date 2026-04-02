import { Worker, Job } from 'bullmq';
import { prisma } from '../../config/database.js';
import { connection, QUEUE_NAME, JobType } from '../constants.js';
import { logger } from '../../config/logger.js';

export const cleanupWorker = new Worker(
    QUEUE_NAME,
    async (job: Job) => {
        if (job.name === JobType.CLEANUP_EXPIRED_TOKENS) {
            logger.info('🧹 Starting Cleanup Job: Expired Tokens');

            try {
                const now = new Date();
                const deleted = await prisma.refreshToken.deleteMany({
                    where: {
                        OR: [
                            { expiresAt: { lt: now } },
                            { isRevoked: true }
                        ]
                    }
                });

                logger.info(`✅ Cleanup finished: Deleted ${deleted.count} tokens`);
                return { deleted: deleted.count };
            } catch (error: any) {
                logger.error('❌ Cleanup Job Failed', { error: error.message });
                throw error;
            }
        }
    },
    {
        // @ts-ignore
        connection
    }
);

cleanupWorker.on('completed', (job) => {
    logger.debug(`Job ${job.id} [${job.name}] completed`);
});

cleanupWorker.on('failed', (job, err) => {
    logger.error(`Job ${job?.id} [${job?.name}] failed`, { error: err.message });
});

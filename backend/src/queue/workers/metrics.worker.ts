import { Worker, Job } from 'bullmq';
import { prisma } from '../../config/database.js';
import { connection, QUEUE_NAME, JobType } from '../constants.js';
import { logger } from '../../config/logger.js';
import { DashboardService } from '../../modules/dashboard/dashboard.service.js';

export const metricsWorker = new Worker(
    QUEUE_NAME,
    async (job: Job) => {
        if (job.name === JobType.METRICS_AGGREGATION) {
            logger.info('📊 Starting Metrics Aggregation Job');

            try {
                const stores = await prisma.store.findMany({
                    where: { isActive: true },
                    select: { id: true }
                });

                // PERFORMANCE FIX: Use batched parallel processing with concurrency limit
                const BATCH_SIZE = 10;
                const CONCURRENCY = 3;
                for (let i = 0; i < stores.length; i += BATCH_SIZE) {
                    const batch = stores.slice(i, i + BATCH_SIZE);
                    await Promise.all(batch.map((store: { id: string }) => DashboardService.getSummary(store.id)));
                }

                logger.info(`✅ Metrics aggregated for ${stores.length} stores`);
                return { processed: stores.length };
            } catch (error: any) {
                logger.error('❌ Metrics Job Failed', { error: error.message });
                throw error;
            }
        }
    },
    {
        // @ts-ignore
        connection
    }
);

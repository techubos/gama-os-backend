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

                for (const store of stores) {
                    await DashboardService.getSummary(store.id);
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

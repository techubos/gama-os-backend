import { Queue } from 'bullmq';
import { logger } from '../config/logger.js';
import { QUEUE_NAME, connection, JobType } from './constants.js';
import { cleanupWorker } from './workers/cleanup.worker.js';
import { metricsWorker } from './workers/metrics.worker.js';
import { reportsWorker } from './workers/reports.worker.js';

// Inicializa a fila principal
export const systemQueue = new Queue(QUEUE_NAME, {
    // @ts-ignore
    connection,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: 'exponential',
            delay: 1000,
        },
        removeOnComplete: true,
        removeOnFail: false,
    },
});

// Inicializadores
export const setupQueues = async () => {
    logger.info('🚀 Setting up BullMQ workers and recurring jobs...');

    // Assegurar que os workers sejam carregados (opcional se já importados acima)
    const _workers = [cleanupWorker, metricsWorker, reportsWorker];

    // 2. Agendar Jobs Recorrentes
    // Cleanup de tokens a cada 6 horas
    await systemQueue.add(
        JobType.CLEANUP_EXPIRED_TOKENS,
        {},
        {
            repeat: {
                every: 6 * 60 * 60 * 1000 // 6 horas
            }
        }
    );

    // Agregação de métricas a cada 1 hora
    await systemQueue.add(
        JobType.METRICS_AGGREGATION,
        {},
        {
            repeat: {
                every: 60 * 60 * 1000 // 1 hora
            }
        }
    );

    logger.info('✅ Recurring jobs scheduled');
};

logger.info(`✅ BullMQ Queue [${QUEUE_NAME}] initialized`);

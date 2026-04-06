import { metricWorker } from './metric.worker.js';
import { stockWorker } from './stock.worker.js';
import { auditWorker } from './audit.worker.js';
import { notificationWorker } from './notification.worker.js';
import { cleanupWorker } from './cleanup.worker.js';
import { metricsWorker as metricsAggregationWorker } from './metrics.worker.js';
import { reportsWorker } from './reports.worker.js';
import { trialExpirationWorker } from './trial-expiration.worker.js';
import { trialNotificationsWorker } from './trial-notifications.worker.js';
import { setupQueues } from '../index.js';
import { jobsProcessedTotal, jobsFailedTotal } from '../../monitoring/metrics.js';
import { logger } from '../../config/logger.js';

const workers = [
    metricWorker,
    stockWorker,
    auditWorker,
    notificationWorker,
    cleanupWorker,
    metricsAggregationWorker,
    reportsWorker,
    trialExpirationWorker,
    trialNotificationsWorker,
];

// Anexar ouvintes de métricas para todos os workers
workers.forEach(worker => {
    worker.on('completed', () => {
        jobsProcessedTotal.inc();
    });
    worker.on('failed', () => {
        jobsFailedTotal.inc();
    });
});

// Inicializar agendamentos
setupQueues().catch(err => {
    logger.error('[Queue] Erro ao configurar filas e agendamentos:', err);
});

logger.info('[Queue] Todos os workers do sistema foram inicializados com monitoramento.');

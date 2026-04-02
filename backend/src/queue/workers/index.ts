import { metricWorker } from './metric.worker.js';
import { stockWorker } from './stock.worker.js';
import { auditWorker } from './audit.worker.js';
import { notificationWorker } from './notification.worker.js';
import { cleanupWorker } from './cleanup.worker.js';
import { metricsWorker as metricsAggregationWorker } from './metrics.worker.js';
import { reportsWorker } from './reports.worker.js';
import { setupQueues } from '../index.js';
import { jobsProcessedTotal, jobsFailedTotal } from '../../monitoring/metrics.js';

const workers = [
    metricWorker,
    stockWorker,
    auditWorker,
    notificationWorker,
    cleanupWorker,
    metricsAggregationWorker,
    reportsWorker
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
    console.error('[Queue] Erro ao configurar filas e agendamentos:', err);
});

console.log('[Queue] Todos os workers do sistema foram inicializados com monitoramento.');

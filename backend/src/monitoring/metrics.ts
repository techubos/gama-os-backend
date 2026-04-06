import client from 'prom-client';
import { Request, Response, NextFunction } from 'express';
import { logger } from '../config/logger.js';

/**
 * Inicializa a coleta de métricas. Deve ser chamado no setup do servidor,
 * não durante o import estático para evitar deadlocks.
 */
export const initMetrics = () => {
    client.collectDefaultMetrics();
    logger.info('[Metrics] Default metrics collection started.');
};

// 1. HTTP Requests Total
export const httpRequestsTotal = new client.Counter({
    name: 'http_requests_total',
    help: 'Total de requisições HTTP recebidas',
    labelNames: ['method', 'route', 'status']
});

// 2. HTTP Request Duration
export const httpRequestDurationDuration = new client.Histogram({
    name: 'http_request_duration_ms',
    help: 'Duração das requisições HTTP em ms',
    labelNames: ['method', 'route'],
    buckets: [50, 100, 200, 500, 1000, 2000, 5000]
});

// 3. Database metrics
export const dbQueryDuration = new client.Histogram({
    name: 'db_query_duration_ms',
    help: 'Duração das consultas ao banco de dados em ms',
    labelNames: ['model', 'action'],
    buckets: [10, 50, 100, 300, 500, 1000, 2000, 5000]
});

export const slowQueriesTotal = new client.Counter({
    name: 'slow_queries_total',
    help: 'Total de queries lentas (> 300ms)',
    labelNames: ['model', 'action']
});

// 4. Job Stats
export const queueJobsTotal = new client.Counter({
    name: 'queue_jobs_total',
    help: 'Total de jobs processados na fila',
    labelNames: ['queue', 'job_name', 'status']
});

// Alias para compatibilidade com código existente
export const jobsProcessedTotal = {
    inc: () => queueJobsTotal.inc({ status: 'completed' })
};
export const jobsFailedTotal = {
    inc: () => queueJobsTotal.inc({ status: 'failed' })
};

// 5. Error Rate
export const errorRateTotal = new client.Counter({
    name: 'error_rate_total',
    help: 'Total de erros capturados',
    labelNames: ['type', 'code']
});

// 5. Cache Stats
export const cacheHitsTotal = new client.Counter({
    name: 'cache_hits_total',
    help: 'Total de hits no cache Redis'
});

export const cacheMissesTotal = new client.Counter({
    name: 'cache_misses_total',
    help: 'Total de misses no cache Redis'
});

/**
 * Middleware para coletar métricas de cada requisição HTTP
 */
export const metricsMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();

    res.on('finish', () => {
        const duration = Date.now() - start;
        const route = req.route ? req.route.path : req.path;

        httpRequestsTotal.inc({
            method: req.method,
            route,
            status: res.statusCode
        });

        httpRequestDurationDuration.observe({
            method: req.method,
            route
        }, duration);
    });

    next();
};

/**
 * Handler para o endpoint /metrics do Prometheus
 */
export const metricsHandler = async (_req: Request, res: Response) => {
    res.set('Content-Type', client.register.contentType);
    res.end(await client.register.metrics());
};

import { PrismaClient, Prisma } from '@prisma/client';
import { logger } from './logger.js';
import { registerGuards } from '../database/guards/register-guards.js';
import { slowQueriesTotal, dbQueryDuration } from '../monitoring/metrics.js';

const basePrisma = new PrismaClient({
    log: [
        { emit: 'event', level: 'query' },
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
        { emit: 'event', level: 'info' }
    ],
});

// Ativar ULTRA GUARD (Tenant Isolation + Limits + Monitoring)
const prisma = registerGuards(basePrisma);

/**
 * ⚠️ unsafePrisma — Prisma client SEM tenant guard.
 * USO RESTRITO: Apenas para operações de autenticação cross-tenant
 * (ex: buscar user por email sem storeId durante login).
 * NUNCA usar para operações normais do sistema.
 */
const unsafePrisma = basePrisma;

basePrisma.$on('query' as any, (e: any) => {
    const duration = e.duration;

    // Registrar métricas de performance para TODAS as queries
    dbQueryDuration.observe({
        model: 'unknown',
        action: 'query'
    }, duration);

    // Log de debug em desenvolvimento
    if (process.env.NODE_ENV === 'development') {
        logger.debug('Prisma Query', {
            query: e.query,
            params: e.params,
            duration: `${duration}ms`,
        });
    }

    // Detecção de Query Lenta (> 100ms conforme Patch)
    if (duration > 100) {
        logger.warn('⚠️ Slow query detected', {
            query: e.query,
            params: e.params,
            duration: `${duration}ms`
        });

        // Incrementar métrica do Prometheus
        slowQueriesTotal.inc({
            model: 'unknown', // O evento de query do Prisma não fornece o model diretamente
            action: 'query'
        });
    }
});

basePrisma.$on('error' as any, (e: any) => {
    logger.error('Prisma Error', { message: e.message });
});

basePrisma.$on('warn' as any, (e: any) => {
    logger.warn('Prisma Warning', { message: e.message });
});

export { prisma, unsafePrisma, Prisma };

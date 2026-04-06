import { PrismaClient, Prisma } from '@prisma/client';
import { logger } from './logger.js';
import { registerGuards } from '../database/guards/register-guards.js';
import { slowQueriesTotal, dbQueryDuration } from '../monitoring/metrics.js';
import { SLOW_QUERY_THRESHOLD_DB_MS } from '../constants.js';

// Connection pool configuration for 20k+ users
// PERFORMANCE FIX: Increased default from 200 to 1000 connections to handle concurrent load
const DATABASE_CONNECTION_LIMIT = parseInt(process.env.DATABASE_CONNECTION_LIMIT || '1000', 10);
const DATABASE_POOL_TIMEOUT = parseInt(process.env.DATABASE_POOL_TIMEOUT || '30', 10);

function buildDatabaseUrlWithPool(baseUrl: string | undefined): string | undefined {
    if (!baseUrl) return undefined;

    const separator = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${separator}connection_limit=${DATABASE_CONNECTION_LIMIT}&pool_timeout=${DATABASE_POOL_TIMEOUT}`;
}

const basePrisma = new PrismaClient({
    log: [
        { emit: 'event', level: 'query' },
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
        { emit: 'event', level: 'info' }
    ],
    datasources: {
        db: {
            url: buildDatabaseUrlWithPool(process.env.DATABASE_URL)
        }
    }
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
    if (duration > SLOW_QUERY_THRESHOLD_DB_MS) {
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

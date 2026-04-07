import { PrismaClient } from '@prisma/client';
import { tenantGuard } from './tenant.guard.js';
import { queryMonitorGuard } from './query-monitor.guard.js';

/**
 * Registra todos os guards ULTRA GUARD no Prisma
 * NOTA: limitGuard foi removido - era placeholder, limite real está em prisma-limit-middleware.ts
 */
export function registerGuards(prisma: any) {
    return prisma
        .$extends(tenantGuard)
        .$extends(queryMonitorGuard);
}

import { PrismaClient } from '@prisma/client';
import { tenantGuard } from './tenant.guard.js';
import { limitGuard } from './limit.guard.js';
import { queryMonitorGuard } from './query-monitor.guard.js';

/**
 * Registra todos os guards ULTRA GUARD no Prisma
 */
export function registerGuards(prisma: any) {
    return prisma
        .$extends(tenantGuard)
        .$extends(limitGuard)
        .$extends(queryMonitorGuard);
}

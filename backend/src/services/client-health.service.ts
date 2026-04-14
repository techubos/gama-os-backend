import { prisma } from '../config/database.js';
import { logger } from '../config/logger.js';
import { NotFoundError } from '../utils/errors.js';
import { redis } from '../config/redis.js';
import { Prisma } from '@prisma/client';

const INACTIVE_THRESHOLD_DAYS = 60;
const VERY_INACTIVE_THRESHOLD_DAYS = 90;

/**
 * Service para calcular e gerenciar saúde do cliente
 * Score baseado em: recência + frequência + valor
 */
export class ClientHealthService {
  /**
   * Calcula o health score de um cliente
   * Fórmula: (recência × 0.4) + (frequência × 0.3) + (monetário × 0.3)
   * PERFORMANCE FIX: Usa aggregações SQL em vez de carregar todos os registros em memória
   */
  static async calculateScore(storeId: string, clientId: string) {
    const oneYearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);

    // PERFORMANCE FIX: Single aggregation query per entity instead of loading all records
    const [ordersAgg, salesAgg, quotesAgg, lastOrder, lastSale] = await Promise.all([
      prisma.serviceOrder.aggregate({
        where: { clientId, storeId, createdAt: { gte: oneYearAgo } },
        _count: { id: true },
        _sum: { totalAmount: true },
      }),
      prisma.sale.aggregate({
        where: { clientId, storeId, createdAt: { gte: oneYearAgo } },
        _count: { id: true },
        _sum: { netAmount: true },
      }),
      prisma.quote.count({
        where: { clientId, storeId, createdAt: { gte: oneYearAgo } }
      }),
      prisma.serviceOrder.findFirst({
        where: { clientId, storeId, createdAt: { gte: oneYearAgo } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true }
      }),
      prisma.sale.findFirst({
        where: { clientId, storeId, createdAt: { gte: oneYearAgo } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true }
      }),
    ]);

    const allDates: Date[] = [
      ...(lastOrder ? [lastOrder.createdAt] : []),
      ...(lastSale ? [lastSale.createdAt] : []),
    ].filter(Boolean);

    const lastActivityAt = allDates.length > 0
      ? new Date(Math.max(...allDates.map((d: Date) => d.getTime())))
      : null;

    const daysSinceLastActivity = lastActivityAt
      ? Math.floor((Date.now() - lastActivityAt.getTime()) / (1000 * 60 * 60 * 24))
      : 999;

    const recencyScore = Math.max(0, 100 - daysSinceLastActivity * 1.11);

    // Frequency: completed orders + sales + approved/converted quotes
    const activityCount = (ordersAgg._count?.id || 0) + (salesAgg._count?.id || 0) + (quotesAgg || 0);
    const frequencyScore = Math.min(100, activityCount * 20);

    // Monetary: sum of all revenue
    const totalRevenue = Number(ordersAgg._sum?.totalAmount || 0) + Number(salesAgg._sum?.netAmount || 0);

    let monetaryScore = 10;
    if (totalRevenue >= 300000) monetaryScore = 100;
    else if (totalRevenue >= 150000) monetaryScore = 80;
    else if (totalRevenue >= 50000) monetaryScore = 60;
    else if (totalRevenue >= 10000) monetaryScore = 30;

    const score = Math.round(recencyScore * 0.4 + frequencyScore * 0.3 + monetaryScore * 0.3);

    let healthStatus = 'healthy';
    if (score >= 80) healthStatus = 'healthy';
    else if (score >= 50) healthStatus = 'attention';
    else healthStatus = 'critical';

    let inactiveLevel = 'none';
    let inactiveSince: Date | null = null;

    if (daysSinceLastActivity >= VERY_INACTIVE_THRESHOLD_DAYS) {
      inactiveLevel = 'very_inactive';
      inactiveSince = new Date(Date.now() - VERY_INACTIVE_THRESHOLD_DAYS * 24 * 60 * 60 * 1000);
    } else if (daysSinceLastActivity >= INACTIVE_THRESHOLD_DAYS) {
      inactiveLevel = 'inactive';
      inactiveSince = new Date(Date.now() - INACTIVE_THRESHOLD_DAYS * 24 * 60 * 60 * 1000);
    }

    return {
      score,
      healthStatus,
      inactiveLevel,
      inactiveSince,
      lastActivityAt,
      metrics: { totalRevenue, activityCount, daysSinceLastActivity },
    };
  }

  /**
   * Salva o score calculado no cliente
   */
  static async updateClientHealth(storeId: string, clientId: string) {
    const healthData = await this.calculateScore(storeId, clientId);

    await prisma.client.update({
      where: { id: clientId, storeId },
      data: {
        healthScore: healthData.score,
        healthStatus: healthData.healthStatus,
        lastActivityAt: healthData.lastActivityAt,
        inactiveSince: healthData.inactiveSince,
        inactiveLevel: healthData.inactiveLevel,
      },
    });

    return healthData;
  }

  /**
   * Lista clientes em risco (score < 50 ou inativos)
   */
  static async getAtRiskClients(storeId: string, options?: { minDaysInactive?: number }) {
    const threshold = options?.minDaysInactive || 0;
    const thresholdDate = new Date(
      Date.now() - threshold * 24 * 60 * 60 * 1000
    );

    // Primeiro, recalculamos scores para clientes que precisam
    const clients = await prisma.client.findMany({
      where: {
        storeId,
        isActive: true,
        OR: [
          { healthScore: { lt: 50 } },
          { inactiveLevel: { not: 'none' } },
          { lastActivityAt: { lte: thresholdDate } },
        ],
      },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        healthScore: true,
        healthStatus: true,
        inactiveLevel: true,
        inactiveSince: true,
        lastActivityAt: true,
        reactivatedAt: true,
        createdAt: true,
      },
      orderBy: [{ inactiveLevel: 'desc' }, { healthScore: 'asc' }],
      take: 500, // SECURITY: hard limit to prevent unbounded query DoS
    });

    // PERFORMANCE FIX: Batch load ALL client metrics in single query instead of N+1
    // Each getClientMetrics was 5 queries per client - with 100 clients that was 500 queries
    const clientIds = clients.map((c: any) => c.id);

    // Single aggregated query to get all metrics at once
    const metricsData = await prisma.$queryRaw<Array<{ clientId: string; orderCount: bigint; salesCount: bigint; quoteCount: bigint; orderRevenue: bigint; salesRevenue: bigint }>>`
        WITH client_ids AS (SELECT unnest(${clientIds})::uuid as id)
        SELECT
            c.id as "clientId",
            COALESCE((SELECT COUNT(*) FROM "ServiceOrder" so WHERE so."clientId" = c.id AND so."storeId" = ${storeId}), 0) as "orderCount",
            COALESCE((SELECT COUNT(*) FROM "Sale" s WHERE s."clientId" = c.id AND s."storeId" = ${storeId}), 0) as "salesCount",
            COALESCE((SELECT COUNT(*) FROM "Quote" q WHERE q."clientId" = c.id AND q."storeId" = ${storeId}), 0) as "quoteCount",
            COALESCE((SELECT SUM(so."totalAmount") FROM "ServiceOrder" so WHERE so."clientId" = c.id AND so."storeId" = ${storeId} AND so.status = 'DELIVERED'), 0) as "orderRevenue",
            COALESCE((SELECT SUM(s."netAmount") FROM "Sale" s WHERE s."clientId" = c.id AND s."storeId" = ${storeId}), 0) as "salesRevenue"
        FROM "Client" c
        WHERE c.id IN (SELECT id FROM client_ids)
    `.catch(() => []) as Array<{ clientId: string; orderCount: bigint; salesCount: bigint; quoteCount: bigint; orderRevenue: bigint; salesRevenue: bigint }>;

    // Build lookup map for O(1) access
    const metricsMap = new Map(metricsData.map(m => [m.clientId, {
        totalOrders: Number(m.orderCount),
        totalSales: Number(m.salesCount),
        totalQuotes: Number(m.quoteCount),
        totalRevenue: Number(m.orderRevenue) + Number(m.salesRevenue)
    }]));

    // Enrich with pre-loaded metrics in memory - O(n) instead of O(n*5 queries)
    const enrichedClients = clients.map((client: any) => {
        const metrics = metricsMap.get(client.id) || { totalOrders: 0, totalSales: 0, totalQuotes: 0, totalRevenue: 0 };
        const daysSinceActivity = client.lastActivityAt
            ? Math.floor(
                (Date.now() - new Date(client.lastActivityAt).getTime()) / (1000 * 60 * 60 * 24)
            )
            : 999;

        return {
            ...client,
            daysSinceActivity,
            ...metrics,
        };
    });

    return enrichedClients;
  }

  /**
   * Pega métricas simples de um cliente
   */
  static async getClientMetrics(clientId: string, storeId: string) {
    const [orders, sales, quotes] = await Promise.all([
      prisma.serviceOrder.count({ where: { clientId, storeId } }),
      prisma.sale.count({ where: { clientId, storeId } }),
      prisma.quote.count({ where: { clientId, storeId } }),
    ]);

    const totalRevenue = await prisma.serviceOrder.aggregate({
      where: { clientId, storeId, status: { in: ['DELIVERED'] } },
      _sum: { totalAmount: true },
    });

    const salesRevenue = await prisma.sale.aggregate({
      where: { clientId, storeId },
      _sum: { netAmount: true },
    });

    return {
      totalOrders: orders,
      totalSales: sales,
      totalQuotes: quotes,
      totalRevenue: (totalRevenue._sum.totalAmount || 0) + (salesRevenue._sum.netAmount || 0),
    };
  }

  /**
   * Reativa um cliente
   */
  static async reactivate(
    storeId: string,
    clientId: string,
    userId: string,
    note?: string
  ) {
    return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // SECURITY: Read inside transaction to prevent TOCTOU race
      const client = await tx.client.findFirst({
        where: { id: clientId, storeId, deletedAt: null },
      });

      if (!client) {
        throw new NotFoundError('Cliente');
      }

      if (client.isActive) {
        throw new Error('Cliente já está ativo');
      }

      const updated = await tx.client.update({
        where: { id: clientId, storeId },
        data: {
          isActive: true,
          healthScore: 0,
          healthStatus: 'new',
          inactiveLevel: 'none',
          inactiveSince: null,
          reactivatedAt: new Date(),
          reactivatedBy: userId,
          reactivationNote: note || null,
        },
      });

      return updated;
    });
  }

  /**
   * Recalcula scores de todos os clientes de uma loja
   * PERFORMANCE FIX: Processa em chunks paralelos em vez de sequencial
   * De N queries sequenciais para ~N/concurrency queries paralelas
   * SECURITY: Adiciona Redis lock para evitar execuções concorrentes
   */
  static async recalculateAll(storeId: string) {
    // Try to acquire lock to prevent concurrent executions
    const lockKey = `client-health:recalculate:${storeId}`;
    const lockTTL = 300; // 5 minutes max

    try {
      const lockAcquired = await redis.set(lockKey, '1', 'EX', lockTTL, 'NX');
      if (!lockAcquired) {
        throw new Error('Recalculation already in progress for this store');
      }
    } catch (error: any) {
      if (error.message?.includes('already in progress')) {
        throw error;
      }
      // If Redis fails, proceed anyway (don't block critical operation)
    }

    try {
      const clients = await prisma.client.findMany({
        where: { storeId, isActive: true },
        select: { id: true },
        take: 1000, // SECURITY: hard limit to prevent unbounded query DoS
      });

      if (clients.length === 0) return { total: 0, updated: 0 };

      const CONCURRENCY = 10; // Max parallel updates
      let updated = 0;

      // Process in chunks of CONCURRENCY to avoid overwhelming the DB
      for (let i = 0; i < clients.length; i += CONCURRENCY) {
        const chunk = clients.slice(i, i + CONCURRENCY);
        const results = await Promise.allSettled(
          chunk.map((client: any) => this.updateClientHealth(storeId, client.id))
        );
        results.forEach((result, idx) => {
          if (result.status === 'fulfilled') updated++;
          else logger.error(`Erro ao calcular score para cliente ${chunk[idx].id}:`, result.reason);
        });
      }

      return { total: clients.length, updated };
    } finally {
      // Release lock
      try {
        await redis.del(lockKey);
      } catch {}
    }
  }
}

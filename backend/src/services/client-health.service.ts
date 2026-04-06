import { prisma } from '../config/database.js';
import { logger } from '../config/logger.js';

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
   */
  static async calculateScore(storeId: string, clientId: string) {
    const client = await prisma.client.findFirst({
      where: { id: clientId, storeId },
      include: {
        serviceOrders: {
          where: {
            createdAt: {
              gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000), // últimos 12 meses
            },
          },
          select: { id: true, status: true, totalAmount: true, createdAt: true },
        },
        sales: {
          where: {
            createdAt: {
              gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000),
            },
          },
          select: { id: true, netAmount: true, createdAt: true },
        },
        quotes: {
          where: {
            createdAt: {
              gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000),
            },
          },
          select: { id: true, status: true, createdAt: true },
        },
        interactions: {
          where: {
            createdAt: {
              gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000),
            },
          },
          select: { id: true, type: true, createdAt: true },
        },
      },
    });

    if (!client) {
      return { score: 0, status: 'new', lastActivityAt: null };
    }

    // 1. Recency Score (0-100) - baseado na última atividade
    const allDates: Date[] = [
      ...client.serviceOrders.map((o: any) => o.createdAt),
      ...client.sales.map((s: any) => s.createdAt),
      ...client.quotes.map((q: any) => q.createdAt),
      ...client.interactions.map((i: any) => i.createdAt),
    ];

    const lastActivityAt = allDates.length > 0
      ? new Date(Math.max(...allDates.map((d: any) => d.getTime())))
      : null;

    const daysSinceLastActivity = lastActivityAt
      ? Math.floor((Date.now() - lastActivityAt.getTime()) / (1000 * 60 * 60 * 24))
      : 999; // Se nunca teve atividade

    const recencyScore = Math.max(0, 100 - daysSinceLastActivity * 1.11); // 90 dias = 0

    // 2. Frequency Score (0-100) - baseado em atividades relevantes
    const relevantActivities = [
      ...client.serviceOrders.filter((o: any) => ['DELIVERED', 'COMPLETED'].includes(o.status)),
      ...client.sales,
      ...client.quotes.filter((q: any) => q.status === 'APPROVED' || q.status === 'CONVERTED'),
    ];
    
    const activityCount = relevantActivities.length;
    const frequencyScore = Math.min(100, activityCount * 20); // 5+ = 100

    // 3. Monetary Score (0-100) - baseado em receita total
    const totalRevenue =
      client.serviceOrders.reduce((sum: number, o: any) => sum + (o.totalAmount || 0), 0) +
      client.sales.reduce((sum: number, s: any) => sum + (s.netAmount || 0), 0);

    let monetaryScore = 10; // default
    if (totalRevenue >= 300000) monetaryScore = 100;
    else if (totalRevenue >= 150000) monetaryScore = 80;
    else if (totalRevenue >= 50000) monetaryScore = 60;
    else if (totalRevenue >= 10000) monetaryScore = 30;

    // Score final
    const score = Math.round(
      recencyScore * 0.4 + frequencyScore * 0.3 + monetaryScore * 0.3
    );

    // Status de saúde
    let healthStatus = 'healthy';
    if (score >= 80) healthStatus = 'healthy';
    else if (score >= 50) healthStatus = 'attention';
    else if (score >= 20) healthStatus = 'critical';
    else healthStatus = 'critical';

    // Status de inatividade (separado do score)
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
      metrics: {
        totalRevenue,
        activityCount,
        daysSinceLastActivity,
      },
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
    const client = await prisma.client.findFirst({
      where: { id: clientId, storeId },
    });

    if (!client) {
      throw new Error('Cliente não encontrado');
    }

    // Atualiza campos de reativação
    const updated = await prisma.client.update({
      where: { id: clientId, storeId },
      data: {
        reactivatedAt: new Date(),
        reactivatedBy: userId,
        reactivationNote: note || null,
        // O score será recalculado na próxima consulta
      },
    });

    return updated;
  }

  /**
   * Recalcula scores de todos os clientes de uma loja
   */
  static async recalculateAll(storeId: string) {
    const clients = await prisma.client.findMany({
      where: { storeId, isActive: true },
      select: { id: true },
    });

    let updated = 0;
    for (const client of clients) {
      try {
        await this.updateClientHealth(storeId, client.id);
        updated++;
      } catch (error) {
        logger.error(`Erro ao calcular score para cliente ${client.id}:`, error);
      }
    }

    return { total: clients.length, updated };
  }
}

import { prisma } from '../../../config/database.js';

export class MetricsEngine {
    static async getDashboardMetrics(storeId: string) {
        const today = new Date();
        const startOfMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));

        const [
            activeCount,
            expiringSoonCount,
            totalClaims,
            totalCostResult,
            techMetricsRaw
        ] = await Promise.all([
            // 1. Garantias Ativas
            prisma.warranty.count({
                where: { storeId, status: 'ACTIVE' }
            }),

            // 2. Vencendo em 7 dias
            prisma.warranty.count({
                where: {
                    storeId,
                    status: 'ACTIVE',
                    endDate: {
                        lte: new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000),
                        gte: today
                    }
                }
            }),

            // 3. Total de acionamentos no mês
            prisma.warrantyClaim.count({
                where: {
                    storeId,
                    claimedAt: { gte: startOfMonth }
                }
            }),

            // 4. Custo total de garantias no mês
            prisma.warrantyClaim.aggregate({
                where: {
                    storeId,
                    claimedAt: { gte: startOfMonth }
                },
                _sum: { cost: true }
            }),

            // 5. Retornos por técnico (Top 5)
            prisma.warrantyClaim.groupBy({
                by: ['technicianId'],
                where: { storeId, technicianId: { not: null } },
                _count: { id: true },
                orderBy: { _count: { id: 'desc' } },
                take: 5
            })
        ]);

        // Cast para evitar erros de tipagem do Prisma no groupBy
        const techMetrics = techMetricsRaw as Array<{ technicianId: string | null; _count: { id: number } }>;

        // Enriquecer nomes dos técnicos
        const technicianIds = techMetrics
            .map((m: any) => m.technicianId)
            .filter((id): id is string => id !== null);

        const technicians = await prisma.user.findMany({
            where: { storeId, id: { in: technicianIds } },
            select: { id: true, name: true },
            take: 100
        });

        const enrichedTechMetrics = techMetrics.map((m: any) => {
            const tech = technicians.find((t: any) => t.id === m.technicianId);
            return {
                name: tech?.name || 'Desconhecido',
                count: m._count.id
            };
        });

        return {
            totalActive: activeCount,
            expiringSoon: expiringSoonCount,
            monthlyClaims: totalClaims,
            monthlyCost: totalCostResult._sum.cost || 0,
            techReturnRate: enrichedTechMetrics,
            healthScore: this.calculateHealthScore(activeCount, totalClaims)
        };
    }

    private static calculateHealthScore(active: number, claims: number): number {
        if (active === 0) return 100;
        const rate = (claims / active) * 100;
        const score = 100 - (rate * 5); // Cada 1% de claim tira 5 pontos
        return Math.max(0, Math.min(100, Math.round(score)));
    }
}

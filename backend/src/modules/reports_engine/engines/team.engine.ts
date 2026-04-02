import { prisma } from '../../../config/database.js';
import { parseDateRange } from '../utils/date-range.js';
import { TeamPerformance } from '../types/reports.types.js';

export class TeamEngine {
    /**
     * Calcula performance do time eliminando queries N+1.
     * Usa groupBy e agregações filtradas.
     */
    static async getTeamPerformance(storeId: string, startDate?: string, endDate?: string): Promise<TeamPerformance[]> {
        const { start, end } = parseDateRange(startDate, endDate);

        // 1. Buscar todos os usuários da loja (filtrado por role se necessário)
        const users = await prisma.user.findMany({
            where: { storeId, isActive: true },
            select: { id: true, name: true, role: true },
            take: 500
        });

        const userIds = users.map((u: any) => u.id);

        // 2. Agregação de Vendas por Vendedor (SEM N+1)
        const salesStats = await prisma.sale.groupBy({
            by: ['sellerId'],
            where: {
                storeId,
                sellerId: { in: userIds },
                status: 'COMPLETED',
                createdAt: { gte: start, lte: end }
            },
            _sum: { netAmount: true },
            _count: { id: true },
            take: 500
        });

        // 3. Agregação de OS por Técnico (SEM N+1)
        const osStats = await prisma.serviceOrder.groupBy({
            by: ['technicianId'],
            where: {
                storeId,
                technicianId: { in: userIds },
                status: 'DELIVERED',
                deliveredAt: { gte: start, lte: end }
            },
            _count: { id: true },
            take: 500
        });

        // Mapas para busca rápida O(1)
        const salesMap = new Map(salesStats.map((s: any) => [s.sellerId, s]));
        const osMap = new Map(osStats.map((o: any) => [o.technicianId, o]));

        // 4. Consolidar resultados
        return users.map((user: any) => {
            const saleData = salesMap.get(user.id) as any;
            const osData = osMap.get(user.id) as any;

            return {
                id: user.id,
                name: user.name,
                role: user.role,
                revenue: Number(saleData?._sum?.netAmount || 0) / 100,
                salesCount: saleData?._count?.id || 0,
                osCount: osData?._count?.id || 0
            };
        });
    }
}

import { prisma } from '../../../config/database.js';
import { parseDateRange } from '../utils/date-range.js';
import { OSStats } from '../types/reports.types.js';

export class OSEngine {
    static async getOSStats(storeId: string, startDate?: string, endDate?: string): Promise<OSStats> {
        const { start, end } = parseDateRange(startDate, endDate);

        // 1. Contagens básicas e agregações financeiras
        const [counts, deliveredCounts, finances] = await Promise.all([
            prisma.serviceOrder.count({
                where: { storeId, createdAt: { gte: start, lte: end } }
            }),
            prisma.serviceOrder.count({
                where: {
                    storeId,
                    status: 'DELIVERED',
                    createdAt: { gte: start, lte: end }
                }
            }),
            prisma.serviceOrder.aggregate({
                where: {
                    storeId,
                    status: 'DELIVERED',
                    createdAt: { gte: start, lte: end }
                },
                _sum: { totalAmount: true },
                _avg: { totalAmount: true }
            })
        ]);

        const pending = await prisma.serviceOrder.count({
            where: {
                storeId,
                status: { notIn: ['DELIVERED', 'CANCELLED'] },
                createdAt: { gte: start, lte: end }
            }
        });

        // 2. Cálculo de Turnaround Time (Average)
        // Para evitar carregar milhares de registros, usamos findMany com limite ou agregação bruta se o DB suportar.
        // Aqui usamos uma amostra dos últimos 100 para cálculo de média de tempo se não houver campo de duração.
        const turnaroundSample = await prisma.serviceOrder.findMany({
            where: {
                storeId,
                status: 'DELIVERED',
                deliveredAt: { not: null },
                createdAt: { gte: start, lte: end }
            },
            select: { createdAt: true, deliveredAt: true },
            take: 100,
            orderBy: { deliveredAt: 'desc' }
        });

        let totalHours = 0;
        turnaroundSample.forEach((os: any) => {
            if (os.deliveredAt) {
                const diff = os.deliveredAt.getTime() - os.createdAt.getTime();
                totalHours += diff / (1000 * 60 * 60);
            }
        });

        const avgHours = turnaroundSample.length > 0 ? totalHours / turnaroundSample.length : 0;

        return {
            total: counts,
            completedCount: deliveredCounts,
            pending,
            averageTurnaroundHours: avgHours,
            averageTurnaroundDays: avgHours / 24,
            avgRevenue: (Number(finances._avg.totalAmount || 0)) / 100,
            completionRate: counts > 0 ? (deliveredCounts / counts) * 100 : 0
        };
    }

    static async getDevicesReport(storeId: string, startDate?: string, endDate?: string) {
        const { start, end } = parseDateRange(startDate, endDate);
        const data = await prisma.serviceOrder.groupBy({
            by: ['deviceBrand', 'deviceModel'],
            where: {
                storeId,
                createdAt: { gte: start, lte: end }
            },
            _count: { id: true },
            _sum: { totalAmount: true },
            take: 1000
        });

        return data.map((d: any) => ({
            brand: d.deviceBrand || 'Outros',
            model: d.deviceModel || 'Outros',
            count: d._count.id,
            revenue: Number(d._sum.totalAmount || 0) / 100
        })).sort((a: any, b: any) => b.count - a.count);
    }
}

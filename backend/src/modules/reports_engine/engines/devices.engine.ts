import { prisma } from '../../../config/database.js';

export interface DeviceReport {
    brand: string;
    model: string;
    count: number;
    revenue: number;
}

export class DevicesEngine {
    /**
     * Calcula relatório de dispositivos vendidos.
     * Agrega por marca e modelo.
     */
    static async getDevicesReport(
        storeId: string,
        startDate?: string,
        endDate?: string
    ): Promise<DeviceReport[]> {
        const whereClause: any = {
            storeId,
            status: 'COMPLETED',
        };

        if (startDate || endDate) {
            whereClause.createdAt = {};
            if (startDate) whereClause.createdAt.gte = new Date(startDate);
            if (endDate) whereClause.createdAt.lte = new Date(endDate);
        }

        // Buscar vendas de dispositivos (produtos do tipo DEVICE ou vendas com device相关信息)
        const sales = await prisma.sale.findMany({
            where: whereClause,
            select: {
                items: {
                    where: {
                        product: {
                            category: 'DEVICE', // Assuming devices have DEVICE category
                        },
                    },
                    select: {
                        productId: true,
                        quantity: true,
                        unitPrice: true,
                        product: {
                            select: {
                                brand: true,
                                model: true,
                            },
                        },
                    },
                },
            },
        });

        // Agregar por brand + model
        const deviceMap = new Map<string, { brand: string; model: string; count: number; revenue: number }>();

        for (const sale of sales) {
            for (const item of sale.items) {
                const key = `${item.product.brand}-${item.product.model}`;
                const existing = deviceMap.get(key);

                if (existing) {
                    existing.count += item.quantity;
                    existing.revenue += Number(item.unitPrice) * item.quantity;
                } else {
                    deviceMap.set(key, {
                        brand: item.product.brand || 'Unknown',
                        model: item.product.model || 'Unknown',
                        count: item.quantity,
                        revenue: Number(item.unitPrice) * item.quantity,
                    });
                }
            }
        }

        // Converter para array e ordenar por revenue
        const result: DeviceReport[] = Array.from(deviceMap.values())
            .map(d => ({
                brand: d.brand,
                model: d.model,
                count: d.count,
                revenue: Math.round(d.revenue / 100), // Convert from cents
            }))
            .sort((a, b) => b.revenue - a.revenue);

        return result;
    }

    /**
     * Estatísticas rápidas de dispositivos para dashboard TV Mode
     */
    static async getDevicesStats(storeId: string) {
        const [
            totalDevices,
            lowStockDevices,
            outOfStockDevices,
            totalValue,
        ] = await Promise.all([
            prisma.deviceUnit.count({
                where: { storeId, status: 'AVAILABLE' },
            }),
            prisma.deviceUnit.count({
                where: { storeId, stock: { gt: 0, lte: 3 }, status: 'AVAILABLE' },
            }),
            prisma.deviceUnit.count({
                where: { storeId, stock: { lte: 0 }, status: 'AVAILABLE' },
            }),
            prisma.deviceUnit.aggregate({
                where: { storeId, status: 'AVAILABLE' },
                _sum: { salePrice: true },
            }),
        ]);

        return {
            totalDevices,
            lowStockDevices,
            outOfStockDevices,
            totalValue: Math.round(Number(totalValue._sum.salePrice || 0) / 100),
        };
    }
}

export class StoreDailyMetricService {
    static getTodayNormalized(): Date {
        const date = new Date();
        date.setHours(0, 0, 0, 0);
        return date;
    }

    static async recordSale(tx: any, storeId: string, netAmount: number, costAmount: number) {
        const date = this.getTodayNormalized();
        const profit = netAmount - costAmount;

        await tx.storeDailyMetric.upsert({
            where: { storeId_date: { storeId, date } },
            update: {
                salesCount: { increment: 1 },
                salesRevenue: { increment: netAmount },
                salesCost: { increment: costAmount },
                salesProfit: { increment: profit }
            },
            create: {
                storeId,
                date,
                salesCount: 1,
                salesRevenue: netAmount,
                salesCost: costAmount,
                salesProfit: profit
            }
        });
    }

    static async recordSaleCancel(tx: any, storeId: string, netAmount: number, costAmount: number) {
        const date = this.getTodayNormalized();
        // NÃO usar Math.max(0,...) - valores negativos são VÁLIDOS (vendas亏本, cancelamentos com ajustes)
        const profit = netAmount - costAmount;

        await tx.storeDailyMetric.upsert({
            where: { storeId_date: { storeId, date } },
            update: {
                salesCount: { decrement: 1 },
                salesRevenue: { decrement: netAmount },
                salesCost: { decrement: costAmount },
                salesProfit: { decrement: profit }
            },
            create: {
                storeId,
                date,
                salesCount: 0,
                salesRevenue: 0,
                salesCost: 0,
                salesProfit: 0
            }
        });
    }

    static async recordOsOpened(tx: any, storeId: string) {
        const date = this.getTodayNormalized();

        await tx.storeDailyMetric.upsert({
            where: { storeId_date: { storeId, date } },
            update: {
                osOpened: { increment: 1 }
            },
            create: {
                storeId,
                date,
                osOpened: 1
            }
        });
    }

    static async recordOsClosed(tx: any, storeId: string) {
        const date = this.getTodayNormalized();

        await tx.storeDailyMetric.upsert({
            where: { storeId_date: { storeId, date } },
            update: {
                osClosed: { increment: 1 }
            },
            create: {
                storeId,
                date,
                osClosed: 1
            }
        });
    }

    static async recordTransaction(tx: any, storeId: string, type: 'IN' | 'OUT', amount: number) {
        const date = this.getTodayNormalized();

        if (type === 'IN') {
            await tx.storeDailyMetric.upsert({
                where: { storeId_date: { storeId, date } },
                update: { transactionsIn: { increment: amount } },
                create: { storeId, date, transactionsIn: amount }
            });
        } else if (type === 'OUT') {
            await tx.storeDailyMetric.upsert({
                where: { storeId_date: { storeId, date } },
                update: { transactionsOut: { increment: amount } },
                create: { storeId, date, transactionsOut: amount }
            });
        }
    }
}

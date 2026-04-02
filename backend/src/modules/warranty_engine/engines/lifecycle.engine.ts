import { prisma } from '../../../config/database.js';

export class LifecycleEngine {
    /**
     * Anula garantias vinculadas a uma OS cancelada
     */
    static async voidByServiceOrder(storeId: string, serviceOrderId: string) {
        return await prisma.warranty.updateMany({
            where: { serviceOrderId, storeId, status: 'ACTIVE' },
            data: {
                status: 'VOIDED' as any,
                notes: '[VOID] OS Cancelada'
            }
        });
    }

    /**
     * Anula garantias vinculadas a uma Venda cancelada
     */
    static async voidBySale(storeId: string, saleId: string) {
        return await prisma.warranty.updateMany({
            where: { saleId, storeId, status: 'ACTIVE' },
            data: {
                status: 'VOIDED' as any,
                notes: '[VOID] Venda Cancelada'
            }
        });
    }
}

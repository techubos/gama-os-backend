import { prisma } from '../../../config/database.js';

export class ExpirationEngine {
    /**
     * Varre o banco em busca de garantias vencidas e atualiza o status
     * SECURITY: storeId é SEMPRE obrigatório — Update global cross-tenant foi REMOVIDO
     * Se um job global precisar processar todas as lojas, deve iterar sobre cada storeId
     */
    static async processExpirations(storeId: string) {
        const today = new Date();

        const result = await prisma.warranty.updateMany({
            where: {
                storeId,
                endDate: { lt: today },
                status: 'ACTIVE'
            },
            data: { status: 'EXPIRED' as any }
        });

        return result.count;
    }
}

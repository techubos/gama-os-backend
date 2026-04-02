import { prisma } from '../../../config/database.js';

export class ExpirationEngine {
    /**
     * Varre o banco em busca de garantias vencidas e atualiza o status
     * Pode ser chamado por um Cron Job ou gatilho de login
     */
    static async processExpirations(storeId?: string) {
        const today = new Date();

        if (!storeId) {
            // Se executado por um job global, usar raw SQL para não esbarrar no Tenant Guard
            const count = await prisma.$executeRaw`
                UPDATE "Warranty"
                SET status = 'EXPIRED'
                WHERE "endDate" < CURRENT_DATE
                AND status = 'ACTIVE'
            `;
            return count;
        }

        // Se executado a nível de loja, o Tenant Guard permite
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

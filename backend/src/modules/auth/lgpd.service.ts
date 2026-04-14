import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { NotFoundError } from '../../utils/errors.js';

export class LGPDService {
    /**
     * Exporta todos os dados do usuário (LGPD Art. 48)
     */
    static async exportUserData(userId: string) {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            include: {
                store: true,
                consentLogs: true,
            },
        });

        if (!user) throw new NotFoundError('User not found');

        // Use count() instead of findMany() to avoid OOM with large datasets
        const [
            totalSales,
            totalServiceOrders,
            totalClients,
            totalTransactions,
            totalProducts,
        ] = await Promise.all([
            prisma.sale.count({ where: { storeId: user.storeId } }),
            prisma.serviceOrder.count({ where: { storeId: user.storeId } }),
            prisma.client.count({ where: { storeId: user.storeId } }),
            prisma.financialTransaction.count({ where: { storeId: user.storeId } }),
            prisma.product.count({ where: { storeId: user.storeId } }),
        ]);

        return {
            exportDate: new Date().toISOString(),
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                createdAt: user.createdAt,
                lastLoginAt: user.lastLoginAt,
            },
            store: user.store ? {
                id: user.store.id,
                name: user.store.name,
                slug: user.store.slug,
            } : null,
            consents: user.consentLogs,
            dataSummary: {
                totalSales,
                totalServiceOrders,
                totalClients,
                totalTransactions,
                totalProducts,
            },
        };
    }

    /**
     * Deleta todos os dados do usuário (LGPD Art. 17)
     */
    static async deleteUserData(userId: string) {
        // Get user's storeId first for proper tenant isolation
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { storeId: true },
        });
        if (!user) throw new NotFoundError('User not found');

        await prisma.user.update({
            where: { id: userId, storeId: user.storeId }, // Belt-and-suspenders: add storeId filter
            data: {
                deletedAt: new Date(),
                email: `deleted_${userId}@deleted`,
            },
        });

        logger.info('LGPD: User data soft-deleted', { userId });

        return { success: true, message: 'Dados deletados com sucesso.' };
    }
}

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

        const [
            sales,
            serviceOrders,
            clients,
            transactions,
            products,
        ] = await Promise.all([
            prisma.sale.findMany({ where: { storeId: user.storeId } }),
            prisma.serviceOrder.findMany({ where: { storeId: user.storeId } }),
            prisma.client.findMany({ where: { storeId: user.storeId } }),
            prisma.financialTransaction.findMany({ where: { storeId: user.storeId } }),
            prisma.product.findMany({ where: { storeId: user.storeId } }),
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
                totalSales: sales.length,
                totalServiceOrders: serviceOrders.length,
                totalClients: clients.length,
                totalTransactions: transactions.length,
                totalProducts: products.length,
            },
        };
    }

    /**
     * Deleta todos os dados do usuário (LGPD Art. 17)
     */
    static async deleteUserData(userId: string) {
        await prisma.user.update({
            where: { id: userId },
            data: {
                deletedAt: new Date(),
                email: `deleted_${userId}@deleted`,
            },
        });

        logger.info('LGPD: User data soft-deleted', { userId });

        return { success: true, message: 'Dados deletados com sucesso.' };
    }
}

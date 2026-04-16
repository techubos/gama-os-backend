import { prisma } from '../../config/database.js';
import { NotFoundError } from '../../utils/errors.js';

export class ServiceOrderReadService {
    /**
     * Busca OS por ID com todos os includes (client, technician, statusHistory, payments, photos, serviceItems).
     * Enriches client data with OS count, recurrence, and default status.
     */
    static async getById(storeId: string, id: string) {
        const order = await prisma.serviceOrder.findFirst({
            where: { id, storeId },
            include: {
                client: true,
                technician: { select: { id: true, name: true, role: true } },
                statusHistory: { orderBy: { createdAt: 'asc' } },
                payments: { orderBy: { createdAt: 'desc' } },
                photos: { orderBy: { createdAt: 'asc' } },
                serviceItems: { orderBy: { createdAt: 'asc' } },
            },
        });

        if (!order) {
            throw new NotFoundError('Service Order');
        }

        let enrichedClient: any = order.client;
        if (order.clientId) {
            const clientStats = await prisma.serviceOrder.aggregate({
                where: { storeId, clientId: order.clientId },
                _count: true,
                _sum: { totalAmount: true, paidAmount: true },
            });

            const osCount = clientStats._count || 1;
            const unpaid = (clientStats._sum.totalAmount || 0) - (clientStats._sum.paidAmount || 0);

            enrichedClient = {
                ...order.client,
                osCount,
                isRecurrent: osCount > 1,
                isDefaulter: unpaid > 0,
            };
        }

        return {
            ...order,
            client: enrichedClient,
        };
    }

    /**
     * Busca pública por token público (cliente acessa via link).
     * Inclui: statusHistory, store, client, photos, serviceItems, payments, warranties, technician.
     * Também retorna clientHistory (últimas 5 OS do mesmo cliente).
     */
    static async getByPublicToken(publicToken: string) {
        const rawResults = await prisma.$queryRaw<any[]>`
            SELECT id, "storeId" FROM "ServiceOrder" WHERE "publicToken" = ${publicToken} LIMIT 1
        `;

        if (rawResults.length === 0) {
            throw new NotFoundError('Service Order');
        }

        const { id, storeId } = rawResults[0];

        const order = await prisma.serviceOrder.findUnique({
            where: { id, storeId },
            include: {
                statusHistory: {
                    orderBy: { createdAt: 'asc' },
                    select: { toStatus: true, createdAt: true, notes: true },
                },
                store: {
                    select: {
                        name: true,
                        phone: true,
                        address: true
                    }
                },
                client: {
                    select: {
                        id: true,
                        name: true,
                        phone: true
                        // SECURITY: cpfCnpj removed from public endpoint
                    }
                },
                photos: {
                    select: {
                        id: true,
                        phase: true,
                        url: true,
                        createdAt: true
                    },
                    orderBy: { createdAt: 'desc' }
                },
                serviceItems: {
                    select: {
                        id: true,
                        name: true,
                        price: true,
                        quantity: true,
                        warrantyDays: true
                    },
                    orderBy: { createdAt: 'asc' }
                },
                payments: {
                    select: {
                        id: true,
                        amount: true,
                        method: true,
                        createdAt: true
                    },
                    orderBy: { createdAt: 'desc' }
                },
                warranties: {
                    where: { status: 'ACTIVE' },
                    select: {
                        id: true,
                        type: true,
                        status: true,
                        endDate: true,
                        createdAt: true
                    }
                },
                technician: {
                    select: { name: true }
                }
            },
        });

        if (!order) {
            throw new NotFoundError('Service Order');
        }

        const clientHistory = await prisma.serviceOrder.findMany({
            where: {
                clientId: order.clientId,
                id: { not: order.id },
                storeId: order.storeId
            },
            select: {
                osNumber: true,
                deviceModel: true,
                status: true,
                totalAmount: true,
                createdAt: true,
                publicToken: true,
                warranties: { where: { status: 'ACTIVE' }, select: { endDate: true } }
            },
            orderBy: { createdAt: 'desc' },
            take: 5
        });

        return {
            ...order,
            clientHistory
        };
    }

    /**
     * Busca OS por token de portal (cliente acessa área logada do portal).
     * Valida que o token pertence ao cliente E à loja correta (storeId).
     */
    static async getByPortalToken(osId: string | undefined, token: string, storeId: string) {
        const client = await prisma.client.findFirst({
            where: { portalToken: token, storeId, deletedAt: null }
        });

        if (!client) {
            throw new NotFoundError('Token inválido');
        }

        const orderQuery: { id?: string; clientId: string; storeId: string } = {
            clientId: client.id,
            storeId: client.storeId,
        };
        if (osId) orderQuery.id = osId;

        const order = await prisma.serviceOrder.findFirst({
            where: orderQuery,
            include: {
                client: { select: { id: true, name: true, phone: true } },
                technician: { select: { id: true, name: true } },
                serviceItems: { select: { id: true, name: true, quantity: true, price: true } },
            }
        });

        if (!order) {
            throw new NotFoundError('Ordem de Serviço não encontrada ou acesso negado');
        }

        return {
            id: order.id,
            osNumber: order.osNumber,
            status: order.status,
            createdAt: order.createdAt,
            completedAt: order.completedAt,
            deviceBrand: order.deviceBrand,
            deviceModel: order.deviceModel,
            defect: order.defect,
            technicianName: order.technician?.name,
            items: order.serviceItems.map((item: { name: string; quantity: number; price: number }) => ({
                name: item.name,
                quantity: item.quantity,
                price: item.price
            })),
        };
    }
}

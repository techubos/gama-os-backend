import { prisma } from '../../../config/database.js';
import { AppError } from '../../../utils/errors.js';
import { WarrantyStatus, WarrantyType, Prisma } from '@prisma/client';
import { CreationEngine } from '../engines/creation.engine.js';
import { ClaimsEngine } from '../engines/claims.engine.js';
import { MetricsEngine } from '../engines/metrics.engine.js';
import { CreateWarrantyInput, ClaimWarrantyInput } from '../types/warranty.types.js';

export class WarrantyService {
    static async list(storeId: string, page = 1, limit = 10, filters: any = {}) {
        const skip = (page - 1) * limit;
        const now = new Date();

        const where: Prisma.WarrantyWhereInput = { storeId };

        if (filters.status) where.status = filters.status;
        if (filters.type) where.type = filters.type;
        if (filters.clientId) where.clientId = filters.clientId;

        if (filters.startDate || filters.endDate) {
            where.createdAt = {};
            if (filters.startDate) where.createdAt.gte = new Date(filters.startDate);
            if (filters.endDate) where.createdAt.lte = new Date(filters.endDate);
        }

        if (filters.search) {
            where.OR = [
                { client: { name: { contains: filters.search, mode: 'insensitive' } } },
                { description: { contains: filters.search, mode: 'insensitive' } }
            ];
        }

        // NOTA: ExpirationEngine.processExpirations foi REMOVIDO daqui.
        // Processar expirações DEVE ser feito via cron job, não inline com list.
        // Isso evita side-effects em operações de leitura.

        const [warrantiesRaw, total, metrics] = await Promise.all([
            prisma.warranty.findMany({
                where: { ...where, storeId },
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    client: { select: { id: true, name: true } },
                    product: { select: { id: true, name: true } },
                    serviceOrder: { select: { id: true, osNumber: true } }
                }
            }),
            prisma.warranty.count({ where }),
            MetricsEngine.getDashboardMetrics(storeId)
        ]);

        const warranties = warrantiesRaw.map((w: any) => {
            const diff = new Date(w.endDate).getTime() - now.getTime();
            const days = Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));

            let calculatedStatus = w.status as string;
            if (w.status === 'ACTIVE') {
                if (days === 0) calculatedStatus = 'CRITICAL';
                else if (days <= 7) calculatedStatus = 'EXPIRING';
            }

            return {
                ...w,
                remainingDays: days,
                calculatedStatus
            };
        });

        return {
            warranties,
            metrics,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            }
        };
    }

    static async getById(storeId: string, id: string) {
        const warranty = await prisma.warranty.findFirst({
            where: { id, storeId },
            include: {
                client: true,
                serviceOrder: true,
                product: true,
                claims: {
                    include: {
                        technician: { select: { name: true } }
                    },
                    orderBy: { claimedAt: 'desc' }
                }
            }
        });

        if (!warranty) throw new AppError('Garantia não encontrada', 404);
        return warranty;
    }

    static async create(storeId: string, input: CreateWarrantyInput) {
        return await CreationEngine.create(storeId, input);
    }

    static async updateStatus(storeId: string, id: string, status: WarrantyStatus, notes?: string) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Read inside transaction to prevent TOCTOU race
            const warranty = await tx.warranty.findFirst({ where: { id, storeId } });
            if (!warranty) throw new AppError('Garantia não encontrada', 404);

            return await tx.warranty.update({
                where: { id, storeId },
                data: {
                    status,
                    notes: notes ? `${warranty.notes ? warranty.notes + '\n\n' : ''}${new Date().toISOString()}: ${notes}` : warranty.notes
                }
            });
        });
    }

    static async claim(storeId: string, id: string, input: ClaimWarrantyInput) {
        return await ClaimsEngine.addClaim(storeId, id, input);
    }

    // ✅ PÚBLICO: Busca garantias por token do portal
    static async getByPortalToken(token: string) {
        if (!token) {
            throw new AppError('Token requerido', 400);
        }

        // Buscar cliente pelo token via raw query para extrair storeId (sem bypass)
        const rawClient = await prisma.$queryRaw<{ id: string; storeId: string; name: string; email: string; phone: string | null }[]>`
            SELECT id, "storeId", name, email, phone FROM "Client" WHERE "portalToken" = ${token} LIMIT 1
        `;

        if (rawClient.length === 0) {
            throw new AppError('Token inválido', 401);
        }

        const client = rawClient[0];
        const now = new Date();
        const oneYearAgo = new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), now.getUTCDate()));

        // Buscar garantias ativas e histórico (últimos 12 meses)
        const warranties = await prisma.warranty.findMany({
            where: {
                storeId: client.storeId,
                clientId: client.id,
                createdAt: { gte: oneYearAgo }
            },
            orderBy: { createdAt: 'desc' },
            take: 100, // SECURITY: hard limit (1 year + 100 is reasonable max)
            include: {
                product: { select: { id: true, name: true } },
                serviceOrder: {
                    select: { id: true, osNumber: true, status: true, createdAt: true }
                }
            }
        });

        // Separar ativas e histórico
        const active = warranties.filter((w: typeof warranties[number]) => w.status === 'ACTIVE');
        const history = warranties.filter((w: typeof warranties[number]) => w.status !== 'ACTIVE');

        return {
            client: {
                id: client.id,
                name: client.name,
                email: client.email,
                phone: client.phone
            },
            active: active.map((w: typeof warranties[number]) => ({
                id: w.id,
                status: w.status,
                type: w.type,
                productName: w.product?.name,
                startDate: w.startDate,
                endDate: w.endDate,
                daysRemaining: w.endDate ? Math.max(0, Math.ceil((w.endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))) : null,
                osId: w.serviceOrder?.id,
                osNumber: w.serviceOrder?.osNumber
            })),
            history: history.map((w: typeof warranties[number]) => ({
                id: w.id,
                status: w.status,
                type: w.type,
                productName: w.product?.name,
                startDate: w.startDate,
                endDate: w.endDate,
                osId: w.serviceOrder?.id,
                osNumber: w.serviceOrder?.osNumber
            }))
        };
    }
}

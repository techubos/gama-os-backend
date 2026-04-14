import { prisma, Prisma } from '../../config/database.js';
import { CreateDemandInput, ListDemandsInput, UpdateDemandInput } from './demand.schemas.js';
import { NotFoundError } from '../../utils/errors.js';

export class DeviceDemandService {
    static async create(storeId: string, userId: string, input: CreateDemandInput) {
        return prisma.deviceDemand.create({
            data: {
                storeId,
                createdById: userId,
                clientId: input.clientId || null,
                brand: input.brand,
                model: input.model,
                color: input.color || null,
                storage: input.storage || null,
                desiredPrice: input.desiredPrice ?? null,
                maxPrice: input.maxPrice ?? null,
                notes: input.notes || null,
            }
        });
    }

    static async update(storeId: string, id: string, input: UpdateDemandInput) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Move read inside transaction to prevent TOCTOU race
            const exists = await tx.deviceDemand.findFirst({ where: { id, storeId } });
            if (!exists) throw new NotFoundError('Demanda');

            return tx.deviceDemand.update({
                where: { id, storeId }, // SECURITY: added storeId to WHERE
                data: {
                    status: input.status ?? undefined,
                    notes: input.notes ?? undefined,
                }
            });
        });
    }

    static async list(storeId: string, input: ListDemandsInput) {
        const page = input.page || 1;
        const limit = input.limit || 20;
        const skip = (page - 1) * limit;

        const where: any = { storeId };
        if (input.status) where.status = input.status;
        if (input.search) {
            where.OR = [
                { brand: { contains: input.search, mode: 'insensitive' } },
                { model: { contains: input.search, mode: 'insensitive' } },
                { client: { name: { contains: input.search, mode: 'insensitive' } } },
            ];
        }

        const [items, total] = await Promise.all([
            prisma.deviceDemand.findMany({
                where,
                include: { client: true, createdBy: { select: { id: true, name: true } } },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
            }),
            prisma.deviceDemand.count({ where })
        ]);

        return {
            items,
            pagination: { total, page, totalPages: Math.ceil(total / limit) }
        };
    }
}

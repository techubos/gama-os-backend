import { prisma } from '../../config/database.js';
import { CreateTradeInInput, ListTradeInsInput } from './tradein.schemas.js';

export class DeviceTradeInService {
    static async create(storeId: string, input: CreateTradeInInput) {
        return await prisma.$transaction(async (tx: typeof prisma) => {
            const deviceUnit = await tx.deviceUnit.create({
                data: {
                    storeId,
                    brand: input.brand,
                    model: input.model,
                    color: input.color || null,
                    storage: input.storage || null,
                    imei: input.imei || null,
                    serialNumber: input.serialNumber || null,
                    condition: input.condition,
                    status: 'TRADE_IN',
                    costPrice: input.creditValue,
                    salePrice: 0,
                }
            });

            const tradeIn = await tx.deviceTradeIn.create({
                data: {
                    storeId,
                    deviceUnitId: deviceUnit.id,
                    clientId: input.clientId || null,
                    creditValue: input.creditValue,
                    notes: input.notes || null,
                }
            });

            return { deviceUnit, tradeIn };
        });
    }

    static async list(storeId: string, input: ListTradeInsInput) {
        const page = input.page || 1;
        const limit = input.limit || 20;
        const skip = (page - 1) * limit;

        const where: any = { storeId };
        if (input.search) {
            where.OR = [
                { deviceUnit: { brand: { contains: input.search, mode: 'insensitive' } } },
                { deviceUnit: { model: { contains: input.search, mode: 'insensitive' } } },
                { deviceUnit: { imei: { contains: input.search, mode: 'insensitive' } } },
                { client: { name: { contains: input.search, mode: 'insensitive' } } },
            ];
        }

        const [items, total] = await Promise.all([
            prisma.deviceTradeIn.findMany({
                where,
                include: { deviceUnit: true, client: true, sale: true },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
            }),
            prisma.deviceTradeIn.count({ where })
        ]);

        return {
            items,
            pagination: { total, page, totalPages: Math.ceil(total / limit) }
        };
    }
}

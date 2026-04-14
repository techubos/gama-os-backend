import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/errors.js';
import { CreatePurchaseInput, ListPurchasesInput } from './purchase.schemas.js';
import { Prisma } from '@prisma/client';

export class DevicePurchaseService {
    static async create(storeId: string, userId: string, input: CreatePurchaseInput) {
        return await prisma.$transaction(async (tx: typeof prisma) => {
            // SECURITY: IMEI check inside transaction to prevent TOCTOU race
            if (input.imei) {
                const existing = await tx.deviceUnit.findFirst({
                    where: { storeId, imei: input.imei }
                });
                if (existing) {
                    throw new AppError(
                        `Já existe um aparelho cadastrado com este IMEI nesta loja.`,
                        400, 'DUPLICATE_IMEI'
                    );
                }
            }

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
                    status: 'AVAILABLE',
                    costPrice: input.costPrice,
                    salePrice: input.expectedSalePrice,
                }
            });

            const purchase = await tx.devicePurchase.create({
                data: {
                    storeId,
                    deviceUnitId: deviceUnit.id,
                    sellerName: input.sellerName,
                    sellerCpf: input.sellerCpf,
                    paidAmount: input.costPrice,
                    expectedSalePrice: input.expectedSalePrice,
                    notes: input.notes || null,
                    createdById: userId,
                }
            });

            return { deviceUnit, purchase };
        });
    }

    static async list(storeId: string, input: ListPurchasesInput) {
        const page = input.page || 1;
        const limit = input.limit || 20;
        const skip = (page - 1) * limit;

        const where: any = { storeId };
        if (input.search) {
            where.OR = [
                { sellerName: { contains: input.search, mode: 'insensitive' } },
                { sellerCpf: { contains: input.search, mode: 'insensitive' } },
                { deviceUnit: { brand: { contains: input.search, mode: 'insensitive' } } },
                { deviceUnit: { model: { contains: input.search, mode: 'insensitive' } } },
                { deviceUnit: { imei: { contains: input.search, mode: 'insensitive' } } },
            ];
        }

        const [items, total] = await Promise.all([
            prisma.devicePurchase.findMany({
                where,
                include: { deviceUnit: true, createdBy: { select: { id: true, name: true } } },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
            }),
            prisma.devicePurchase.count({ where })
        ]);

        return {
            items,
            pagination: { total, page, totalPages: Math.ceil(total / limit) }
        };
    }
}

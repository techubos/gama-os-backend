import { prisma } from '../../config/database.js';
import { CreateDeviceInput, ListDevicesInput, UpdateDeviceInput } from './device.schemas.js';
import { NotFoundError } from '../../utils/errors.js';
import { Prisma } from '@prisma/client';

export class DeviceService {
    static async create(storeId: string, input: CreateDeviceInput) {
        const device = await prisma.deviceUnit.create({
            data: {
                storeId,
                productId: input.productId || null,
                brand: input.brand,
                model: input.model,
                color: input.color || null,
                storage: input.storage || null,
                imei: input.imei || null,
                serialNumber: input.serialNumber || null,
                photos: input.photos || [],
                condition: input.condition,
                status: input.status,
                costPrice: input.costPrice,
                salePrice: input.salePrice,
                supplierId: input.supplierId || null,
                notes: input.notes || null,
            }
        });

        return device;
    }

    static async update(storeId: string, id: string, input: UpdateDeviceInput) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Read inside transaction to prevent TOCTOU race
            const exists = await tx.deviceUnit.findFirst({ where: { id, storeId } });
            if (!exists) throw new NotFoundError('Aparelho');

            return tx.deviceUnit.update({
                where: { id },
                data: {
                    productId: input.productId ?? undefined,
                    brand: input.brand ?? undefined,
                    model: input.model ?? undefined,
                    color: input.color ?? undefined,
                    storage: input.storage ?? undefined,
                    imei: input.imei ?? undefined,
                    serialNumber: input.serialNumber ?? undefined,
                    photos: input.photos ?? undefined,
                    condition: input.condition ?? undefined,
                    status: input.status ?? undefined,
                    costPrice: input.costPrice ?? undefined,
                    salePrice: input.salePrice ?? undefined,
                    supplierId: input.supplierId ?? undefined,
                    notes: input.notes ?? undefined,
                }
            });
        });
    }

    static async getById(storeId: string, id: string) {
        const device = await prisma.deviceUnit.findFirst({ where: { id, storeId }, include: { product: true } });
        if (!device) throw new NotFoundError('Aparelho');
        return device;
    }

    static async list(storeId: string, input: ListDevicesInput) {
        const page = input.page || 1;
        const limit = input.limit || 20;
        const skip = (page - 1) * limit;

        const where: any = { storeId };
        if (input.status) where.status = input.status;
        if (input.brand) where.brand = { contains: input.brand, mode: 'insensitive' };
        if (input.model) where.model = { contains: input.model, mode: 'insensitive' };
        if (input.imei) where.imei = { contains: input.imei, mode: 'insensitive' };
        if (input.search) {
            where.OR = [
                { brand: { contains: input.search, mode: 'insensitive' } },
                { model: { contains: input.search, mode: 'insensitive' } },
                { imei: { contains: input.search, mode: 'insensitive' } },
                { serialNumber: { contains: input.search, mode: 'insensitive' } },
            ];
        }

        const [devices, total] = await Promise.all([
            prisma.deviceUnit.findMany({
                where,
                include: { product: true },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
            }),
            prisma.deviceUnit.count({ where })
        ]);

        return {
            items: devices,
            pagination: { total, page, totalPages: Math.ceil(total / limit) }
        };
    }
}

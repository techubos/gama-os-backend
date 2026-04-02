import { prisma } from '../../config/database.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { CreateDeviceSaleInput } from './device-sale.schemas.js';
import { SaleService } from '../sales/sale.service.js';

export class DeviceSaleService {
    static async create(storeId: string, userId: string, input: CreateDeviceSaleInput) {
        const deviceUnit = await prisma.deviceUnit.findFirst({
            where: { id: input.deviceUnitId, storeId },
        });

        if (!deviceUnit) throw new NotFoundError('Aparelho');
        if (deviceUnit.status !== 'AVAILABLE') {
            throw new AppError('Aparelho não está disponível para venda.');
        }

        const finalSalePrice = input.salePrice && input.salePrice > 0 ? input.salePrice : deviceUnit.salePrice;
        if (!finalSalePrice || finalSalePrice <= 0) {
            throw new AppError('Preço de venda inválido para o aparelho.');
        }

        let productId = deviceUnit.productId;

        if (!productId) {
            const product = await prisma.product.create({
                data: {
                    storeId,
                    name: `Aparelho ${deviceUnit.brand} ${deviceUnit.model}${deviceUnit.storage ? ` ${deviceUnit.storage}` : ''}${deviceUnit.color ? ` ${deviceUnit.color}` : ''}`.trim(),
                    brand: deviceUnit.brand,
                    category: 'Aparelhos',
                    sku: `DEVICE-${deviceUnit.id}`,
                    costPrice: deviceUnit.costPrice || 0,
                    salePrice: finalSalePrice,
                    stock: 1,
                    minStock: 0,
                    isSerialized: true,
                    sellInPdv: false,
                    useInOs: false,
                    showOnline: false,
                    allowNegative: false,
                    isOnDemand: false,
                    photos: deviceUnit.photos || [],
                }
            });

            productId = product.id;

            await prisma.deviceUnit.update({
                where: { id: deviceUnit.id },
                data: { productId, salePrice: finalSalePrice },
            });
        } else if (deviceUnit.salePrice !== finalSalePrice) {
            await prisma.deviceUnit.update({
                where: { id: deviceUnit.id },
                data: { salePrice: finalSalePrice },
            });
        }

        await prisma.deviceUnit.update({
            where: { id: deviceUnit.id },
            data: { status: 'RESERVED' },
        });

        try {
            const sale = await SaleService.create(storeId, {
                clientId: input.clientId || null,
                sellerId: userId,
                items: [
                    {
                        productId: productId!,
                        quantity: 1,
                        unitPrice: finalSalePrice,
                        discount: input.discount ?? 0,
                        isOnDemand: false,
                        name: `${deviceUnit.brand} ${deviceUnit.model}${deviceUnit.storage ? ` ${deviceUnit.storage}` : ''}${deviceUnit.color ? ` ${deviceUnit.color}` : ''}`.trim(),
                        deviceUnitId: deviceUnit.id,
                    }
                ],
                payments: input.payments,
                discount: input.discount ?? 0,
                tradeIn: input.tradeIn ? {
                    deviceBrand: input.tradeIn.deviceBrand,
                    deviceModel: input.tradeIn.deviceModel,
                    deviceImei: input.tradeIn.deviceImei,
                    value: input.tradeIn.value,
                } : null,
                notes: input.notes || null,
                saleType: 'DEVICE',
            });

            await prisma.deviceUnit.update({
                where: { id: deviceUnit.id },
                data: { status: 'SOLD', soldAt: new Date(), salePrice: finalSalePrice },
            });

            const tradeInRecord = input.tradeIn
                ? await prisma.deviceTradeIn.findFirst({ where: { storeId, saleId: sale.id }, select: { id: true } })
                : null;

            return { sale, tradeInId: tradeInRecord?.id || null };
        } catch (error) {
            await prisma.deviceUnit.update({
                where: { id: deviceUnit.id },
                data: { status: 'AVAILABLE' },
            });
            throw error;
        }
    }
}

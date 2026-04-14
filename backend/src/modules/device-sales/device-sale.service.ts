import { prisma } from '../../config/database.js';
import crypto from 'crypto';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { CreateDeviceSaleInput } from './device-sale.schemas.js';
import { SaleService } from '../sales/sale.service.js';

// SECURITY: Sanitize strings to prevent XSS when interpolating user-controlled data into product names
function sanitizeForProduct(s: string | null | undefined): string {
    return (s || '').replace(/<[^>]*>/g, '').replace(/[<>'"&]/g, '').trim();
}

export class DeviceSaleService {
    static async create(storeId: string, userId: string, input: CreateDeviceSaleInput) {
        // Transação ATÔMICA: validação + reserva + venda (ou full rollback)
        return await prisma.$transaction(async (tx: typeof prisma) => {
            // Busca dentro da transação com lock implícito
            const deviceUnit = await tx.deviceUnit.findFirst({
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

            // 1. Criar/atualizar Product dentro da transação
            let productId = deviceUnit.productId;

            if (!productId) {
                const product = await tx.product.create({
                    data: {
                        storeId,
                        // SECURITY: Sanitized to prevent XSS in product name
                        name: `Aparelho ${sanitizeForProduct(deviceUnit.brand)} ${sanitizeForProduct(deviceUnit.model)}${deviceUnit.storage ? ` ${sanitizeForProduct(deviceUnit.storage)}` : ''}${deviceUnit.color ? ` ${sanitizeForProduct(deviceUnit.color)}` : ''}`.trim(),
                        brand: sanitizeForProduct(deviceUnit.brand),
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

                await tx.deviceUnit.update({
                    where: { id: deviceUnit.id, storeId },
                    data: { productId, salePrice: finalSalePrice },
                });
            } else if (deviceUnit.salePrice !== finalSalePrice) {
                await tx.deviceUnit.update({
                    where: { id: deviceUnit.id, storeId },
                    data: { salePrice: finalSalePrice },
                });
            }

            // ✅ CRITICAL: SELECT FOR UPDATE para evitar double-sale
            const lockResult = await tx.$executeRaw`
                UPDATE "DeviceUnit"
                SET status = 'RESERVED'
                WHERE id = ${deviceUnit.id} AND "storeId" = ${storeId} AND status = 'AVAILABLE'
                RETURNING id
            `;

            if (!lockResult || (Array.isArray(lockResult) && lockResult.length === 0)) {
                throw new AppError('Aparelho não está mais disponível para venda.', 409, 'DEVICE_ALREADY_TAKEN');
            }

            // Chama SaleService.create (que também usa $transaction internamente)
            const sale = await SaleService.create(storeId, {
                clientId: input.clientId || null,
                sellerId: userId,
                items: [{
                    productId: productId!,
                    quantity: 1,
                    unitPrice: finalSalePrice,
                    discount: input.discount ?? 0,
                    isOnDemand: false,
                    name: `${sanitizeForProduct(deviceUnit.brand)} ${sanitizeForProduct(deviceUnit.model)}${deviceUnit.storage ? ` ${sanitizeForProduct(deviceUnit.storage)}` : ''}${deviceUnit.color ? ` ${sanitizeForProduct(deviceUnit.color)}` : ''}`.trim(),
                    deviceUnitId: deviceUnit.id,
                }],
                payments: input.payments,
                // Converter discount de percentage (0-100) para centavos
                discount: Math.round(((input.discount ?? 0) * finalSalePrice) / 100),
                tradeIn: input.tradeIn ? {
                    deviceBrand: input.tradeIn.deviceBrand,
                    deviceModel: input.tradeIn.deviceModel,
                    deviceImei: input.tradeIn.deviceImei,
                    value: input.tradeIn.value,
                } : null,
                notes: input.notes || null,
                saleType: 'DEVICE',
                idempotencyKey: crypto.randomUUID(),
            });

            // Marcar como SOLD
            await tx.deviceUnit.update({
                where: { id: deviceUnit.id, storeId },
                data: { status: 'SOLD', soldAt: new Date(), salePrice: finalSalePrice },
            });

            const tradeInRecord = input.tradeIn
                ? await tx.deviceTradeIn.findFirst({ where: { storeId, saleId: sale.id }, select: { id: true } })
                : null;

            return { sale, tradeInId: tradeInRecord?.id || null };
        });
    }
}

import { prisma } from '../../../config/database.js';
import { AppError } from '../../../utils/errors.js';
import { ValidationEngine } from './validation.engine.js';
import { ProductLoader } from '../utils/product-loader.js';

export class ConversionEngine {
    /**
     * Converte um orçamento para Ordem de Serviço
     */
    static async convertToOrder(tx: any, storeId: string, quoteId: string, userId: string, scenarioId: string) {
        // 1. Buscar Orçamento e Cenário
        const quote = await tx.quote.findUnique({
            where: { id: quoteId, storeId },
            include: {
                scenarios: {
                    where: { id: scenarioId },
                    include: { items: true }
                }
            }
        });

        if (!quote) throw new AppError('Orçamento não encontrado.', 404, 'NOT_FOUND');
        const scenario = quote.scenarios[0];
        if (!scenario) throw new AppError('Cenário não encontrado no orçamento.', 404, 'NOT_FOUND');
        if (!quote.clientId) throw new AppError('Orçamento precisa de um cliente vinculado para ser convertido.', 400, 'CLIENT_REQUIRED');

        // 2. Validar preços e carregar produtos (Fase 5)
        const productIds = scenario.items.map((i: any) => i.productId).filter((id: any) => !!id) as string[];
        const productMap = await ProductLoader.loadAsMap(storeId, productIds);

        for (const item of scenario.items) {
            if (item.productId) {
                const product = productMap.get(item.productId);
                if (product) {
                    ValidationEngine.validatePriceDrift(item.price, product.salePrice);
                }
            }
        }

        // 3. ✅ CORRIGIDO: Obter Próximo Número de OS via OSSequence (era TaskSequence — causa da dessincronização P2002)
        const { SequenceService } = await import('../../../services/sequence.service.js');
        const osNumber = await SequenceService.getNextNumber(tx, storeId, 'OS');

        // 4. Cálculos financeiros específicos de OS
        const laborCost = scenario.items
            .filter((i: any) => i.type === 'SERVICE')
            .reduce((acc: number, cur: any) => acc + (cur.price * cur.quantity), 0);

        const partsCost = scenario.items
            .filter((i: any) => i.type === 'PRODUCT')
            .reduce((acc: number, cur: any) => acc + (cur.price * cur.quantity), 0);

        const serviceOrder = await tx.serviceOrder.create({
            data: {
                osNumber,
                status: 'OPEN',
                priority: 'NORMAL',
                deviceBrand: quote.deviceBrand,
                deviceModel: quote.deviceModel,
                deviceImei: quote.deviceImei,
                reportedIssue: quote.issue,
                diagnosis: quote.diagnosis,
                internalNotes: quote.notes,

                // Financeiro
                laborCost,
                partsCost,
                discount: scenario.discount,
                totalAmount: scenario.netAmount,
                approvedAt: new Date(),
                lastContactAt: new Date(),

                // Relações obrigatórias
                store: { connect: { id: storeId } }, // ✅ reconhecido pelo TenantGuard atualizado
                client: { connect: { id: quote.clientId } },
                technician: userId ? { connect: { id: userId } } : undefined,
                originQuote: { connect: { id: quoteId } },

                serviceItems: {
                    create: scenario.items.map((item: any) => {
                        const product = item.productId ? productMap.get(item.productId) : null;
                        return {
                            storeId, // ✅ obrigatório pelo tenant guard
                            name: item.description,
                            productId: item.productId,
                            quantity: item.quantity,
                            price: item.price,
                            costPrice: product ? (product.costPrice || item.costPrice) : item.costPrice,
                            warrantyDays: product ? (product.warrantyDays || 90) : 90
                        };
                    })
                }
            }
        });

        // 6. Marcar orçamento como convertido
        await tx.quote.update({
            where: { id: quoteId, storeId }, // ✅ query segura com storeId
            data: { status: 'CONVERTED', lastContactAt: new Date() }
        });

        return serviceOrder;
    }
}

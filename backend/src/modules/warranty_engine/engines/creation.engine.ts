import { prisma } from '../../../config/database.js';
import { CreateWarrantyInput } from '../types/warranty.types.js';
import { AppError } from '../../../utils/errors.js';

export class CreationEngine {
    static async create(storeId: string, input: CreateWarrantyInput) {
        // Validar se já existe garantia para esta OS/Venda (Fase 4 - Unique Constraint parcial antes do Prisma)
        if (input.serviceOrderId) {
            const existing = await prisma.warranty.findFirst({
                where: { serviceOrderId: input.serviceOrderId, storeId }
            });
            if (existing) {
                // Se já existe, apenas retornamos a existente ou lançamos erro?
                // Para automação de OS, melhor ser idempotente.
                return existing;
            }
        }

        if (input.saleId) {
            const existing = await prisma.warranty.findFirst({
                where: { saleId: input.saleId, storeId }
            });
            if (existing) return existing;
        }

        return await prisma.warranty.create({
            data: {
                storeId,
                type: input.type,
                clientId: input.clientId,
                serviceOrderId: input.serviceOrderId || null,
                saleId: input.saleId || null,
                productId: input.productId || null,
                description: input.description,
                startDate: input.startDate || new Date(),
                endDate: input.endDate,
                notes: input.notes || null,
                status: 'ACTIVE'
            }
        });
    }

    /**
     * Atalho para criar garantia a partir de uma OS entregue
     */
    static async fromServiceOrder(storeId: string, serviceOrderId: string) {
        const os = await prisma.serviceOrder.findFirst({
            where: { id: serviceOrderId, storeId },
            include: { client: true }
        });

        if (!os) throw new AppError('Ordem de Serviço não encontrada');

        const startDate = os.deliveredAt || new Date();
        const endDate = new Date(startDate);
        endDate.setUTCDate(endDate.getUTCDate() + os.warrantyDays);

        return await this.create(storeId, {
            type: 'SERVICE',
            clientId: os.clientId,
            serviceOrderId: os.id,
            description: `Garantia OS #${os.osNumber} - ${os.deviceModel}`,
            startDate,
            endDate,
            notes: `Gerada automaticamente na entrega da OS #${os.osNumber}`
        });
    }
}

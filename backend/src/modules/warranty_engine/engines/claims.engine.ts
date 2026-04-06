import { prisma } from '../../../config/database.js';
import { ClaimWarrantyInput } from '../types/warranty.types.js';
import { AppError } from '../../../utils/errors.js';
import { Prisma } from '@prisma/client';

export class ClaimsEngine {
    static async addClaim(storeId: string, warrantyId: string, input: ClaimWarrantyInput) {
        const warranty = await prisma.warranty.findFirst({
            where: { id: warrantyId, storeId }
        });

        if (!warranty) throw new AppError('Garantia não encontrada');
        if (warranty.status !== 'ACTIVE') throw new AppError('Garantia não está ativa');

        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // 0. Travar a linha da garantia para evitar race conditions
            await tx.$executeRaw`
                SELECT 1 FROM "Warranty" WHERE id = ${warrantyId} FOR UPDATE
            `;

            // 1. Criar registro de claim
            const claim = await tx.warrantyClaim.create({
                data: {
                    warrantyId,
                    storeId,
                    reason: input.reason,
                    cost: input.cost,
                    technicianId: input.technicianId || null,
                    resolution: input.resolution || null,
                    photos: input.photos as any || []
                }
            });

            // 2. Atualizar garantia (contadores e status)
            await tx.warranty.update({
                where: { id: warrantyId, storeId },
                data: {
                    claimsCount: { increment: 1 },
                    totalCost: { increment: input.cost },
                    status: 'CLAIMED' as any
                }
            });

            // 3. Gerar transação financeira de custo (OUT)
            if (input.cost > 0) {
                // Buscar ou criar categoria de garantia
                let category = await tx.transactionCategory.findFirst({
                    where: { storeId, name: 'Custos de Garantia', type: 'OUT' }
                });

                if (!category) {
                    category = await tx.transactionCategory.create({
                        data: {
                            storeId,
                            name: 'Custos de Garantia',
                            type: 'OUT'
                        }
                    });
                }

                await tx.financialTransaction.create({
                    data: {
                        storeId,
                        type: 'OUT',
                        status: 'PAID',
                        amount: input.cost,
                        originalAmount: input.cost, // Custos de garantia não têm taxa
                        description: `Custo de Retorno/Garantia: ${input.reason} (Ref: ${warranty.description})`,
                        dueDate: new Date(),
                        paidDate: new Date(),
                        categoryId: category.id
                    }
                });
            }

            return claim;
        });
    }
}

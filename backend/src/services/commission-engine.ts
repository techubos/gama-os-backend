import { Prisma, CommissionBase, CommissionType } from '@prisma/client';
import { MonetaryUtil } from '../utils/monetary';

type CommissionCalculationInput = {
    storeId: string;
    userId: string;
    module: string; // 'pdv' | 'os' | 'product' | 'service'
    saleId?: string;
    serviceOrderId?: string;
    grossAmount: number; // centavos
    netAmount: number; // centavos
    profitAmount: number; // centavos (netAmount - costAmount)
};

// Tipo para regra retornada por raw query
type CommissionRuleRow = {
    id: string;
    storeId: string;
    userId: string | null;
    module: string;
    type: CommissionType;
    base: CommissionBase;
    value: string | number; // Decimal vem como string em raw query
    isActive: boolean;
};

export class CommissionEngine {
    static async generate(tx: Prisma.TransactionClient, input: CommissionCalculationInput) {
        // ─────────────────────────────────────────────────────────────
        // LOCK PESSIMISTA: SELECT ... FOR UPDATE
        // Previne que regra seja alterada durante o cálculo da comissão
        // ─────────────────────────────────────────────────────────────
        const rules = await tx.$queryRaw<CommissionRuleRow[]>`
            SELECT id, "storeId", "userId", module, type, base, value, "isActive"
            FROM "CommissionRule"
            WHERE "storeId" = ${input.storeId}
            AND "isActive" = true
            AND module = ${input.module}
            AND ("userId" = ${input.userId} OR "userId" IS NULL)
            ORDER BY "userId" DESC NULLS LAST
            FOR UPDATE
        `;

        if (rules.length === 0) return;

        // Pega a regra mais específica (A que tem userId settado, ou a primeira global)
        const rule = rules[0];

        let baseValue = 0;
        switch (rule.base) {
            case 'GROSS':
                baseValue = input.grossAmount;
                break;
            case 'NET':
                baseValue = input.netAmount;
                break;
            case 'PROFIT':
                baseValue = Math.max(0, input.profitAmount);
                break;
        }

        let commissionAmount = 0;
        if (rule.type === 'PERCENTAGE') {
            commissionAmount = MonetaryUtil.floorCents(baseValue * (Number(rule.value) / 100));
        } else if (rule.type === 'FIXED') {
            commissionAmount = Number(rule.value); // Já deve estar em centavos no banco pra ser consistente ou converter se salvar decimal
        }

        if (commissionAmount > 0) {
            await tx.commission.create({
                data: {
                    storeId: input.storeId,
                    userId: input.userId,
                    amount: commissionAmount,
                    status: 'PENDING',
                    saleId: input.saleId,
                    serviceOrderId: input.serviceOrderId,
                    ruleId: rule.id,
                    baseValue,
                }
            });
        }
    }

    static async cancel(tx: Prisma.TransactionClient, storeId: string, reference: { saleId?: string, serviceOrderId?: string }) {
        if (!reference.saleId && !reference.serviceOrderId) return;

        // SECURITY: Use SELECT FOR UPDATE to lock commission rows and prevent race
        // between checking PAID status and processing cancellations
        // 1. Verificar se existem comissões já PAGAS para esta referência
        const paidCommissions = await tx.$queryRaw<any[]>`
            SELECT c.*, u.name as "userName"
            FROM "Commission" c
            JOIN "User" u ON c."userId" = u.id
            WHERE c."storeId" = ${storeId}
              AND c."saleId" = ${reference.saleId}
              AND c."serviceOrderId" = ${reference.serviceOrderId}
              AND c.status = 'PAID'
            FOR UPDATE OF c
        `;

        // Se houver comissões pagas, criar pendência de ajuste formal (NÃO reverter automaticamente)
        if (paidCommissions.length > 0) {
            for (const comm of paidCommissions) {
                // Criar registro formal de pendência de ajuste
                await tx.commissionAdjustment.create({
                    data: {
                        storeId,
                        commissionId: comm.id,
                        userId: comm.userId,
                        originalAmount: comm.amount,
                        reason: reference.saleId
                            ? 'CANCELAMENTO_DE_VENDA_PDVA'
                            : 'CANCELAMENTO_DE_ORDEM_DE_SERVICO',
                        referenceId: reference.saleId || reference.serviceOrderId || null,
                        referenceType: reference.saleId ? 'SALE' : 'SERVICE_ORDER',
                        status: 'PENDING_ADJUSTMENT',
                        createdBy: 'SYSTEM'
                    }
                });

                // Also log to audit for traceability
                const { AuditService } = await import('./audit-service.js');
                await AuditService.log({
                    storeId,
                    userId: 'SYSTEM',
                    action: 'COMMISSION_ADJUSTMENT_PENDING',
                    module: 'commissions',
                    recordId: comm.id,
                    newData: {
                        message: `Venda/OS cancelada. Comissão do usuário ${comm.userName} já foi PAGA. Criada pendência de ajuste pendente.`,
                        amountCents: comm.amount,
                        reference
                    },
                    riskLevel: 'MEDIUM'
                });
            }
        }

        // 2. Cancelar apenas as comissões que ainda estão PENDING
        await tx.commission.updateMany({
            where: {
                storeId,
                ...reference,
                status: 'PENDING'
            },
            data: { status: 'CANCELLED' }
        });
    }
}

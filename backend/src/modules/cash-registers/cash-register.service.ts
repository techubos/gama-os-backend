import { prisma } from '../../config/database.js';
import { AppError, ConflictError, NotFoundError } from '../../utils/errors.js';
import { OpenCashRegisterInput, CloseCashRegisterInput, AddCashMovementInput } from './cash-register.schemas.js';
import { CashStatus, MovementType, PaymentMethod, Prisma } from '@prisma/client';
import { AuditService } from '../../services/audit-service.js';

export class CashRegisterService {
    static async listAll(storeId: string) {
        const registers = await prisma.cashRegister.findMany({
            where: { storeId },
            take: 100,
            orderBy: { openedAt: 'desc' },
            include: {
                movements: { orderBy: { createdAt: 'asc' }, take: 200 },
            },
        });

        // Para cada registro, garantir que o displaySummary esteja disponível.
        // Caixas FECHADOS: usam o campo summary persistido no fechamento (zero recalculos).
        // Caixas ABERTOS: calculam dinamicamente a partir dos movimentos (único caso legítimo).
        return registers.map((r: any) => {
            if ((r.status === CashStatus.CLOSED || r.status === CashStatus.REOPENED) && r.summary) {
                const s = r.summary as Record<string, number>;
                return {
                    ...r,
                    summary: {
                        totalIn: s.totalIn ?? 0,
                        totalOut: s.totalOut ?? 0,
                        expectedBalance: s.expectedBalance ?? 0,
                        countedBalance: s.countedBalance ?? 0,
                        difference: s.difference ?? 0,
                    },
                };
            }
            // Caixa aberto: calcular a partir dos movimentos
            let totalIn = 0;
            let totalOut = 0;
            r.movements.forEach((m: any) => {
                if (m.type === MovementType.IN) totalIn += m.amount;
                else totalOut += m.amount;
            });
            return {
                ...r,
                summary: {
                    totalIn,
                    totalOut,
                    expectedBalance: r.openingBalance + totalIn - totalOut,
                    countedBalance: 0,
                    difference: 0,
                },
            };
        });
    }

    static async getInsights(storeId: string) {
        // ✅ PERFORMANCE: Não carrega movimentos individuais em memória.
        // Usa o campo `summary` JSON persistido em cada registro ao fechar o caixa.
        const closedRegisters = await prisma.cashRegister.findMany({
            where: { storeId, status: CashStatus.CLOSED },
            take: 100,
            // Sem include: { movements: true } — usa summary JSON
        });

        let totalSales = 0;
        let maxIn = 0;
        let bestRegister: typeof closedRegisters[0] | null = null;

        for (const r of closedRegisters) {
            const s = r.summary as Record<string, number> | null;
            const totalIn = s?.totalIn ?? 0;
            totalSales += totalIn;
            if (totalIn > maxIn) {
                maxIn = totalIn;
                bestRegister = r;
            }
        }

        const avgDaily = closedRegisters.length > 0 ? Math.round(totalSales / closedRegisters.length) : 0;
        const differences = closedRegisters.filter((r: any) => r.difference && r.difference !== 0);
        const totalDifferences = differences.reduce((s: number, r: any) => s + (r.difference ?? 0), 0);

        return {
            totalSales,
            avgDaily,
            bestRegister,
            bestRegisterTotal: maxIn,
            differences,
            totalDifferences,
            count: closedRegisters.length
        };
    }

    static async getCurrent(storeId: string, operatorId: string) {
        const cashRegister = await prisma.cashRegister.findFirst({
            where: {
                storeId,
                operatorId,
                status: {
                    in: [CashStatus.OPEN, CashStatus.REOPENED],
                },
            },
            include: {
                movements: {
                    orderBy: {
                        createdAt: 'desc',
                    },
                    take: 500,
                },
            },
        });

        if (!cashRegister) return null;

        // Calcular liveSummary (Zero cálculos no front)
        let totalIn = 0;
        let totalOut = 0;
        let cashIn = 0;
        let cashOut = 0;
        const methodMap: Record<string, number> = {};

        cashRegister.movements.forEach((m: any) => {
            if (m.type === MovementType.IN) {
                totalIn += m.amount;
                const method = m.method || 'CASH';
                methodMap[method] = (methodMap[method] || 0) + m.amount;
                if (method === 'CASH') cashIn += m.amount;
            } else {
                totalOut += m.amount;
                // Sangrias são sempre em dinheiro
                cashOut += m.amount;
            }
        });

        const expectedBalance = cashRegister.openingBalance + totalIn - totalOut;
        const cashBalance = cashRegister.openingBalance + cashIn - cashOut;

        const liveSummary = {
            totalIn,
            totalOut,
            expectedBalance,
            cashBalance,
            paymentBreakdown: Object.entries(methodMap).map(([method, total]) => ({ method, total }))
        };

        return {
            ...cashRegister,
            liveSummary
        };
    }

    /**
     * Verifica pendências operacionais que devem gerar warning forte
     * NÃO bloqueia o fechamento, mas avisa o operador
     */
    static async getPendingWarnings(storeId: string, operatorId: string) {
        const warnings: Array<{ type: string; message: string; count: number }> = [];

        // 1. Verificar OS abertas com pagamento pendente (não recebido)
        const osWithPendingPayment = await prisma.serviceOrder.findMany({
            where: {
                storeId,
                status: { in: ['IN_PROGRESS', 'PENDING', 'WAITING_APPROVAL'] },
                payments: {
                    some: {
                        status: { in: ['PENDING', 'OVERDUE'] }
                    }
                }
            },
            select: { id: true, osNumber: true },
            take: 100, // SECURITY: hard limit to prevent unbounded query DoS
        });

        if (osWithPendingPayment.length > 0) {
            warnings.push({
                type: 'OS_PENDING_PAYMENT',
                message: `${osWithPendingPayment.length} OS(s) com pagamento pendente`,
                count: osWithPendingPayment.length
            });
        }

        // 2. Verificar OS abertas há mais de 2 dias sem movimento (UTC)
        const now = new Date();
        const twoDaysAgo = new Date(Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            now.getUTCDate() - 2,
            now.getUTCHours(),
            now.getUTCMinutes(),
            now.getUTCSeconds()
        ));

        const staleOS = await prisma.serviceOrder.findMany({
            where: {
                storeId,
                status: { in: ['IN_PROGRESS', 'PENDING', 'WAITING_APPROVAL'] },
                updatedAt: { lt: twoDaysAgo }
            },
            select: { id: true, osNumber: true },
            take: 100, // SECURITY: hard limit to prevent unbounded query DoS
        });

        if (staleOS.length > 0) {
            warnings.push({
                type: 'STALE_OS',
                message: `${staleOS.length} OS(s) sem atualização há mais de 2 dias`,
                count: staleOS.length
            });
        }

        return warnings;
    }

    static async open(storeId: string, operatorId: string, input: OpenCashRegisterInput) {
        // ✅ ATOMIC: Verificar e criar caixa dentro da mesma transação com isolamento Serializable
        // Usa $executeRaw para garantir isolamento SERIALIZABLE real (Prisma $transaction ignora o parâmetro)
        const cashRegister = await prisma.$transaction(async (tx: any) => {
            await tx.$executeRaw`BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE`;

            try {
                // Verificar se já existe um caixa aberto DENTRO da transação
                const existing = await tx.cashRegister.findFirst({
                    where: {
                        storeId,
                        operatorId,
                        status: { in: [CashStatus.OPEN, CashStatus.REOPENED] },
                    },
                });

                if (existing) {
                    throw new ConflictError('Este operador já possui um caixa aberto.');
                }

                const result = await tx.cashRegister.create({
                    data: {
                        storeId,
                        operatorId,
                        openingBalance: input.openingBalance,
                        openingNote: input.openingNote,
                        status: CashStatus.OPEN,
                    },
                });

                await tx.$executeRaw`COMMIT`;
                return result;
            } catch (e) {
                await tx.$executeRaw`ROLLBACK`;
                throw e;
            }
        });

        await AuditService.log({
            storeId,
            userId: operatorId,
            module: 'CASH_REGISTERS',
            action: 'CASH_REGISTER_OPENED',
            recordType: 'CashRegister',
            recordId: cashRegister.id,
            newData: cashRegister,
            riskLevel: 'LOW',
        });

        return cashRegister;
    }

    static async addMovement(storeId: string, operatorId: string, input: AddCashMovementInput) {
        // ─────────────────────────────────────────────────────────────
        // TRANSAÇÃO ATÔMICA COMPLETA: VERIFICAÇÃO + CRIAÇÃO
        // Garante que movimento não seja criado em caixa fechado
        // ─────────────────────────────────────────────────────────────
        const movement = await prisma.$transaction(async (tx: any) => {
            // Usa $executeRaw para garantir isolamento SERIALIZABLE real
            await tx.$executeRaw`BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE`;

            try {
                // 1. Buscar caixa aberto DENTRO da transação
                const current = await tx.cashRegister.findFirst({
                    where: {
                        storeId,
                        operatorId,
                        status: { in: [CashStatus.OPEN, CashStatus.REOPENED] },
                    },
                });

                if (!current) {
                    throw new NotFoundError('Nenhum caixa aberto encontrado para este operador.');
                }

                // 2. Criar movimento de caixa
                const m = await tx.cashMovement.create({
                    data: {
                        storeId,
                        cashRegisterId: current.id,
                        type: input.type,
                        status: 'ACTIVE',
                        amount: input.amount,
                        method: input.method,
                        reason: input.reason,
                        referenceId: input.referenceId,
                        operatorId,
                    },
                });

                // 3. Registrar no Financeiro (dual-write atômico)
                await tx.financialTransaction.create({
                    data: {
                        storeId,
                        type: input.type as any, // IN/OUT matches
                        status: 'PAID',
                        amount: input.amount,
                        originalAmount: input.amount,
                        dueDate: new Date(),
                        paidDate: new Date(),
                        description: `Mov. de Caixa: ${input.reason}`,
                        paymentMethod: input.method || 'CASH',
                        notes: `Operador: ${operatorId} | Caixa #${current.id.substring(0, 8)}`,
                    },
                });

                await tx.$executeRaw`COMMIT`;
                return m;
            } catch (e) {
                await tx.$executeRaw`ROLLBACK`;
                throw e;
            }
        });

        await AuditService.log({
            storeId,
            userId: operatorId,
            action: 'CASH_MOVEMENT',
            module: 'cash-registers',
            recordId: movement.id,
            newData: movement,
            financialImpactCents: input.type === MovementType.IN ? input.amount : -input.amount,
            riskLevel: input.type === MovementType.OUT ? 'MEDIUM' : 'LOW',
        });

        return movement;
    }

    static async close(storeId: string, operatorId: string, input: CloseCashRegisterInput) {
        // ─────────────────────────────────────────────────────────────
        // TRANSAÇÃO ATÔMICA COMPLETA: BUSCA + CÁLCULO + FECHAMENTO
        // ISOLATION: Serializable para prevenir race conditions
        // ─────────────────────────────────────────────────────────────
        const result = await prisma.$transaction(async (tx: any) => {
            // Usa $executeRaw para garantir isolamento SERIALIZABLE real
            await tx.$executeRaw`BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE`;

            try {
                // 1. Buscar caixa aberto DENTRO da transação
                const current = await tx.cashRegister.findFirst({
                    where: {
                        storeId,
                        operatorId,
                        status: { in: [CashStatus.OPEN, CashStatus.REOPENED] },
                    },
                    include: {
                        // FILTRAR: apenas movimentos ativos (não cancelados)
                        movements: {
                            where: { status: 'ACTIVE' },
                            orderBy: { createdAt: 'asc' }
                        },
                    },
                });

                if (!current) {
                    throw new NotFoundError('Nenhum caixa aberto encontrado para este operador.');
                }

                // 2. Calcular saldo esperado DENTRO da transação
                let totalIn = 0;
                let totalOut = 0;

                current.movements.forEach((m: any) => {
                    if (m.type === MovementType.IN) totalIn += m.amount;
                    if (m.type === MovementType.OUT) totalOut += m.amount;
                });

                const expectedBalance = current.openingBalance + totalIn - totalOut;
                const difference = input.countedBalance - expectedBalance;

                // 2.1. Validar motivo da diferença (obrigatório se |diff| > R$ 1,00)
                const ABS_DIFF_THRESHOLD = 100; // 100 centavos = R$ 1,00
                if (Math.abs(difference) > ABS_DIFF_THRESHOLD) {
                    if (!input.differenceReason || input.differenceReason.trim().length < 3) {
                        throw new AppError(
                            'Diferença maior que R$ 1,00 exige motivo obrigatório. Por favor, informe o motivo da divergência.',
                            400
                        );
                    }
                }

                // 3. Atualizar registro do caixa
                const register = await tx.cashRegister.update({
                    where: { id: current.id, storeId }, // SECURITY: added storeId defense-in-depth
                    data: {
                        status: CashStatus.CLOSED,
                        closedAt: new Date(),
                        closingBalance: expectedBalance,
                        countedBalance: input.countedBalance,
                        difference: difference,
                        differenceNote: input.differenceReason,
                        summary: {
                            totalIn,
                            totalOut,
                            expectedBalance,
                            countedBalance: input.countedBalance,
                            difference,
                        },
                    },
                });

                // 4. Registrar Diferença no Financeiro (se houver) para Auditoria
                if (difference !== 0) {
                    const isExtra = difference > 0;
                    await tx.financialTransaction.create({
                        data: {
                            storeId,
                            type: isExtra ? 'IN' : 'OUT',
                            status: 'PAID',
                            amount: Math.abs(difference),
                            originalAmount: Math.abs(difference),
                            dueDate: new Date(),
                            paidDate: new Date(),
                            description: `Ajuste de Diferença de Caixa — Registro #${current.id.substring(0, 8)}`,
                            paymentMethod: 'OTHER',
                            notes: `Fisicamente contado: ${input.countedBalance} | Esperado: ${expectedBalance} | Motivo: ${input.closingNote || 'Não informado'}`,
                        },
                    });
                }

                await tx.$executeRaw`COMMIT`;
                return { register, difference };
            } catch (e) {
                await tx.$executeRaw`ROLLBACK`;
                throw e;
            }
        });

        await AuditService.log({
            storeId,
            userId: operatorId,
            action: 'CLOSE_CASH_REGISTER',
            module: 'cash-registers',
            recordId: result.register.id,
            newData: result.register,
            riskLevel: Math.abs(result.difference) > 0 ? 'MEDIUM' : 'LOW',
            financialImpactCents: result.difference,
        });

        return result.register;
    }
}

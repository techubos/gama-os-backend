import { prisma } from '../../config/database.js';
import { NotFoundError } from '../../utils/errors.js';
import { CreateCardMachineInput, UpdateCardMachineInput, SimulateFeeInput, SimulateVolumeInput } from './card-machine.schemas.js';
import { Prisma, CardMachine } from '@prisma/client';
import { FinancialEngine } from '../../services/financial-engine.js';

// Tipos para queries com select do Prisma
type ReliableTransactionSelect = Pick<Prisma.FinancialTransactionSelect, 'id' | 'amount' | 'originalAmount' | 'feeAmount' | 'feePercentage' | 'machineId' | 'machineNameSnapshot' | 'operatorSnapshot' | 'paymentMethod' | 'paidDate' | 'saleId' | 'serviceOrderId'>;
type SaleSelect = Pick<Prisma.SaleSelect, 'id' | 'number'>;
type ServiceOrderSelect = Pick<Prisma.ServiceOrderSelect, 'id' | 'osNumber'>;
type PaymentSelect = Pick<Prisma.PaymentSelect, 'serviceOrderId' | 'installments'>;

export class CardMachineService {
    static async list(storeId: string) {
        return prisma.cardMachine.findMany({
            where: { storeId },
            take: 100,
            orderBy: { name: 'asc' },
        });
    }

    static async getById(storeId: string, id: string) {
        const machine = await prisma.cardMachine.findFirst({
            where: { id, storeId },
        });

        if (!machine) {
            throw new NotFoundError('Card Machine');
        }

        return machine;
    }

    static async create(storeId: string, input: CreateCardMachineInput) {
        return prisma.cardMachine.create({
            data: {
                storeId,
                name: input.name,
                operator: input.operator,
                maxInstallments: input.maxInstallments,
                hasAutoAdvance: input.hasAutoAdvance,
                receiveDays: input.receiveDays,
                debitFee: input.debitFee,
                credit1xFee: input.credit1xFee,
                installmentFees: input.installmentFees,
                advanceFee: input.advanceFee,
                fixedFee: input.fixedFee,
                isActive: input.isActive,
            }
        });
    }

    static async update(storeId: string, id: string, input: UpdateCardMachineInput) {
        const existing = await prisma.cardMachine.findFirst({
            where: { id, storeId },
        });

        if (!existing) {
            throw new NotFoundError('Card Machine');
        }

        return prisma.cardMachine.update({
            where: { id },
            data: {
                name: input.name !== undefined ? input.name : undefined,
                operator: input.operator !== undefined ? input.operator : undefined,
                maxInstallments: input.maxInstallments !== undefined ? input.maxInstallments : undefined,
                hasAutoAdvance: input.hasAutoAdvance !== undefined ? input.hasAutoAdvance : undefined,
                receiveDays: input.receiveDays !== undefined ? input.receiveDays : undefined,
                debitFee: input.debitFee !== undefined ? input.debitFee : undefined,
                credit1xFee: input.credit1xFee !== undefined ? input.credit1xFee : undefined,
                installmentFees: input.installmentFees !== undefined ? input.installmentFees : undefined,
                advanceFee: input.advanceFee !== undefined ? input.advanceFee : undefined,
                fixedFee: input.fixedFee !== undefined ? input.fixedFee : undefined,
                isActive: input.isActive !== undefined ? input.isActive : undefined,
            }
        });
    }

    static simulateFeeLogic(machine: CardMachine, input: SimulateFeeInput) {
        let feePercentage = 0;

        if (input.method === 'DEBIT_CARD') {
            feePercentage = Number(machine.debitFee) || 0;
        } else if (input.method === 'CREDIT_CARD') {
            if (input.installments <= 1) {
                feePercentage = Number(machine.credit1xFee) || 0;
            } else {
                const installmentFees = (machine.installmentFees as Record<string, number>) || {};
                const fee = installmentFees[input.installments.toString()];
                feePercentage = fee !== undefined ? Number(fee) : (Number(machine.credit1xFee) || 0);
            }
        }

        if (machine.hasAutoAdvance) {
            feePercentage += Number(machine.advanceFee);
        }

        const calculation = FinancialEngine.calculateCardFee({
            amount: input.amount,
            feePercentage,
            fixedFee: machine.fixedFee,
            passFee: false // Na simulação padrão é sempre false
        });

        return {
            ...calculation,
            feePercentage,
            installments: input.installments,
            method: input.method
        };
    }

    static async simulateFee(storeId: string, input: SimulateFeeInput) {
        const machine = await this.getById(storeId, input.machineId);
        return this.simulateFeeLogic(machine, input);
    }

    static async getInsights(storeId: string) {
        const machines = await this.list(storeId);
        const activeMachines = machines.filter((m: any) => m.isActive);

        const totalMachines = activeMachines.length;

        let lowestDebit: number | null = null;
        let highestCredit1x: number | null = null;
        let averageCredit1x = 0;
        const withAutoAdvance = activeMachines.filter((m: any) => m.hasAutoAdvance).map((m: any) => m.name);

        if (totalMachines > 0) {
            lowestDebit = Math.min(...activeMachines.map((m: any) => Number(m.debitFee)));
            highestCredit1x = Math.max(...activeMachines.map((m: any) => Number(m.credit1xFee)));
            averageCredit1x = activeMachines.reduce((acc: number, m: any) => acc + Number(m.credit1xFee), 0) / totalMachines;
        }

        return {
            totalMachines,
            lowestDebit,
            highestCredit1x,
            averageCredit1x,
            withAutoAdvance,
            machines: activeMachines.map((m: any) => ({
                id: m.id,
                name: m.name,
                debitFee: Number(m.debitFee),
                credit1xFee: Number(m.credit1xFee),
                isActive: m.isActive
            }))
        };
    }

    static async simulateVolume(storeId: string, input: SimulateVolumeInput) {
        const activeMachines = await prisma.cardMachine.findMany({
            where: { storeId, isActive: true },
            take: 100
        });

        const results = activeMachines.map((m: any) => {
            const creditVol = Math.round(input.volume * (input.creditPercentage / 100));
            const debitVol = input.volume - creditVol;

            const simCred = this.simulateFeeLogic(m, {
                machineId: m.id,
                amount: creditVol,
                method: 'CREDIT_CARD',
                installments: input.installments
            });

            const simDeb = this.simulateFeeLogic(m, {
                machineId: m.id,
                amount: debitVol,
                method: 'DEBIT_CARD',
                installments: 1
            });

            const totalCost = simCred.feeAmount + simDeb.feeAmount;

            return {
                id: m.id,
                name: m.name,
                cost: totalCost,
                net: input.volume - totalCost
            };
        });

        return results.sort((a: any, b: any) => a.cost - b.cost);
    }

    /**
     * Obtém estatísticas REAIS de vendas por máquina no período
     * Separa dados confiáveis (com machineId) de legados (sem machineId)
     */
    static async getMachineStats(storeId: string, startDate: string, endDate: string) {
        const start = new Date(startDate);
        const end = new Date(endDate);
        end.setUTCHours(23, 59, 59, 999); // Incluir todo o dia final

        // Buscar FinancialTransactions com cartão no período
        const transactions = await prisma.financialTransaction.findMany({
            where: {
                storeId,
                paymentMethod: { in: ['CREDIT_CARD', 'DEBIT_CARD'] },
                paidDate: {
                    gte: start,
                    lte: end
                },
                status: 'PAID'
            },
            select: {
                id: true,
                amount: true,
                originalAmount: true,
                feeAmount: true,
                machineId: true,
                machineNameSnapshot: true,
                operatorSnapshot: true,
                paymentMethod: true,
                paidDate: true,
                saleId: true,
                serviceOrderId: true
            },
            orderBy: { paidDate: 'desc' },
            take: 5000 // SECURITY: hard limit to prevent unbounded query DoS
        });

        // Separar dados confiáveis (com machineId) de legados
        const reliableTransactions = transactions.filter((t: any) => t.machineId !== null);
        const legacyTransactions = transactions.filter((t: any) => t.machineId === null);

        // Calculartotais gerais
        const totalSoldReliable = reliableTransactions.reduce((sum: number, t: any) => sum + (t.originalAmount || t.amount), 0);
        const totalFeesReliable = reliableTransactions.reduce((sum: number, t: any) => sum + (t.feeAmount || 0), 0);
        const totalNetReliable = reliableTransactions.reduce((sum: number, t: any) => sum + t.amount, 0);

        const totalSoldLegacy = legacyTransactions.reduce((sum: number, t: any) => sum + (t.originalAmount || t.amount), 0);
        const totalFeesLegacy = legacyTransactions.reduce((sum: number, t: any) => sum + (t.feeAmount || 0), 0);

        // Agregar por máquina (só dados confiáveis)
        const machineMap = new Map<string, {
            id: string;
            name: string;
            operator: string;
            totalSold: number;
            totalFees: number;
            totalNet: number;
            transactionCount: number;
        }>();

        for (const t of reliableTransactions) {
            const key = t.machineId!;
            if (!machineMap.has(key)) {
                machineMap.set(key, {
                    id: t.machineId!,
                    name: t.machineNameSnapshot || 'Máquina Desconhecida',
                    operator: t.operatorSnapshot || '—',
                    totalSold: 0,
                    totalFees: 0,
                    totalNet: 0,
                    transactionCount: 0
                });
            }
            const m = machineMap.get(key)!;
            m.totalSold += t.originalAmount || t.amount;
            m.totalFees += t.feeAmount || 0;
            m.totalNet += t.amount;
            m.transactionCount += 1;
        }

        // Calculartotais do mês anterior para comparativo
        // previousMonthStart = day 1 of previous month at UTC midnight
        const prevYear = start.getUTCFullYear();
        const prevMonth = start.getUTCMonth() - 1;
        const previousMonthStart = new Date(Date.UTC(prevMonth < 0 ? prevYear - 1 : prevYear, prevMonth < 0 ? 11 : prevMonth, 1));
        // previousMonthEnd = last day of previous month at UTC 23:59:59.999
        const lastDayOfPrevMonth = new Date(Date.UTC(prevMonth < 0 ? prevYear - 1 : prevYear, prevMonth < 0 ? 12 : prevMonth, 0)).getUTCDate();
        const previousMonthEnd = new Date(Date.UTC(prevMonth < 0 ? prevYear - 1 : prevYear, prevMonth < 0 ? 11 : prevMonth, lastDayOfPrevMonth, 23, 59, 59, 999));

        const previousTransactions = await prisma.financialTransaction.findMany({
            where: {
                storeId,
                paymentMethod: { in: ['CREDIT_CARD', 'DEBIT_CARD'] },
                paidDate: {
                    gte: previousMonthStart,
                    lte: previousMonthEnd
                },
                status: 'PAID',
                machineId: { not: null } // Só confiáveis
            }
        });

        const previousMonthTotalSold = previousTransactions.reduce((sum: number, t: any) => sum + (t.originalAmount || t.amount), 0);
        const previousMonthTotalFees = previousTransactions.reduce((sum: number, t: any) => sum + (t.feeAmount || 0), 0);
        const previousMonthTotalNet = previousTransactions.reduce((sum: number, t: any) => sum + t.amount, 0);

        return {
            // Período atual - dados confiáveis
            reliable: {
                totalSold: totalSoldReliable,
                totalFees: totalFeesReliable,
                totalNet: totalNetReliable,
                transactionCount: reliableTransactions.length
            },
            // Período atual - dados legados (sem rastreabilidade)
            legacy: {
                totalSold: totalSoldLegacy,
                totalFees: totalFeesLegacy,
                note: 'Registros sem machineId - rastreabilidade não disponível',
                hasLegacyData: legacyTransactions.length > 0,
                legacyCount: legacyTransactions.length
            },
            // Dados por máquina (só confiáveis)
            machines: Array.from(machineMap.values()).sort((a, b) => b.totalSold - a.totalSold),
            // Comparativo mensal
            previousMonth: {
                totalSold: previousMonthTotalSold,
                totalFees: previousMonthTotalFees,
                totalNet: previousMonthTotalNet
            },
            // Período usado
            period: {
                start: startDate,
                end: endDate,
                hasReliableData: reliableTransactions.length > 0,
                hasLegacyData: legacyTransactions.length > 0
            }
        };
    }

    /**
     * Obtém lista detalhada de transações para conciliação
     * Separa dados confiáveis (com machineId) de legados
     */
    static async getConciliation(storeId: string, input: {
        machineId?: string;
        startDate: string;
        endDate: string;
        includeLegacy?: boolean;
    }) {
        const { machineId, startDate, endDate, includeLegacy } = input;

        // SECURITY: Validar que machineId pertence à storeId (se fornecido)
        if (machineId) {
            const machine = await prisma.cardMachine.findFirst({
                where: { id: machineId, storeId }
            });
            if (!machine) {
                throw new NotFoundError('Card Machine');
            }
        }

        const start = new Date(startDate);
        const end = new Date(endDate);
        end.setUTCHours(23, 59, 59, 999);

        // Condição base
        const baseWhere: any = {
            storeId,
            paymentMethod: { in: ['CREDIT_CARD', 'DEBIT_CARD'] },
            paidDate: { gte: start, lte: end },
            status: 'PAID'
        };

        if (machineId) {
            baseWhere.machineId = machineId;
        }

        // Buscar transações (só confiáveis para o main)
        const reliableTransactions = await prisma.financialTransaction.findMany({
            where: { ...baseWhere, machineId: { not: null } },
            select: {
                id: true,
                amount: true,
                originalAmount: true,
                feeAmount: true,
                feePercentage: true,
                machineId: true,
                machineNameSnapshot: true,
                operatorSnapshot: true,
                paymentMethod: true,
                paidDate: true,
                saleId: true,
                serviceOrderId: true
            },
            orderBy: { paidDate: 'desc' },
            take: 5000 // SECURITY: hard limit to prevent unbounded query DoS
        });

        // Buscar dados legados se solicitado
        let legacyTransactions: any[] = [];
        if (includeLegacy) {
            legacyTransactions = await prisma.financialTransaction.findMany({
                where: { ...baseWhere, machineId: null },
                select: {
                    id: true,
                    amount: true,
                    originalAmount: true,
                    feeAmount: true,
                    paymentMethod: true,
                    paidDate: true,
                    saleId: true,
                    serviceOrderId: true
                },
                orderBy: { paidDate: 'desc' },
                take: 2000 // SECURITY: separate limit for legacy data
            });
        }

        // Para cada transação confiável, buscar OS number ou Sale number
        // SECURITY FIX: Adicionar storeId para prevenir acesso cross-tenant
        const saleIds = reliableTransactions.filter((t: ReliableTransactionSelect) => t.saleId).map((t: ReliableTransactionSelect) => t.saleId);
        const osIds = reliableTransactions.filter((t: ReliableTransactionSelect) => t.serviceOrderId).map((t: ReliableTransactionSelect) => t.serviceOrderId);

        const sales = saleIds.length > 0 ? await prisma.sale.findMany({
            where: { 
                id: { in: saleIds },
                storeId  // ✅ Filtro de tenant - impede lookup cross-tenant
            },
            select: { id: true, number: true }
        }) : [];

        const serviceOrders = osIds.length > 0 ? await prisma.serviceOrder.findMany({
            where: { 
                id: { in: osIds },
                storeId  // ✅ Filtro de tenant - impede lookup cross-tenant
            },
            select: { id: true, osNumber: true }
        }) : [];

        const saleMap = new Map(sales.map((s: SaleSelect) => [s.id, s.number]));
        const osMap = new Map(serviceOrders.map((o: ServiceOrderSelect) => [o.id, o.osNumber]));

        // Buscar installments de Payment relacionado à OS
        // SECURITY FIX: Adicionar storeId para prevenir acesso cross-tenant
        const paymentIds = osIds.length > 0 ? await prisma.payment.findMany({
            where: { 
                serviceOrderId: { in: osIds },
                storeId  // ✅ Filtro de tenant - impede lookup cross-tenant
            },
            select: { id: true, serviceOrderId: true, installments: true }
        }) : [];
        const paymentInstallmentsMap = new Map(paymentIds.map((p: PaymentSelect) => [p.serviceOrderId, p.installments]));

        // Agrupar por máquina
        const machinesMap = new Map<string, any>();

        for (const t of reliableTransactions) {
            const mId = t.machineId!;
            if (!machinesMap.has(mId)) {
                machinesMap.set(mId, {
                    id: mId,
                    name: t.machineNameSnapshot || 'Máquina Desconhecida',
                    operator: t.operatorSnapshot || '—',
                    transactions: [],
                    summary: {
                        totalTransactions: 0,
                        totalGross: 0,
                        totalFees: 0,
                        totalNet: 0
                    }
                });
            }

            const m = machinesMap.get(mId);
            const referenceType = t.saleId ? 'sale' : (t.serviceOrderId ? 'os' : null);
            const referenceNumber = t.saleId ? `Venda #${saleMap.get(t.saleId)}` :
                                   (t.serviceOrderId ? `OS #${osMap.get(t.serviceOrderId)}` : null);

            m.transactions.push({
                id: t.id,
                date: t.paidDate?.toISOString().split('T')[0] || null,
                grossAmount: t.originalAmount || t.amount,
                feeAmount: t.feeAmount || 0,
                netAmount: t.amount,
                feePercentage: t.feePercentage ? String(t.feePercentage) : null,
                method: t.paymentMethod,
                installments: t.serviceOrderId ? (paymentInstallmentsMap.get(t.serviceOrderId) || 1) : 1,
                referenceType,
                referenceId: t.saleId || t.serviceOrderId,
                referenceNumber
            });

            m.summary.totalTransactions += 1;
            m.summary.totalGross += t.originalAmount || t.amount;
            m.summary.totalFees += t.feeAmount || 0;
            m.summary.totalNet += t.amount;
        }

        // Legado
        const legacySummary = {
            totalTransactions: legacyTransactions.length,
            totalGross: legacyTransactions.reduce((sum: number, t: any) => sum + (t.originalAmount || t.amount), 0),
            totalFees: legacyTransactions.reduce((sum: number, t: any) => sum + (t.feeAmount || 0), 0)
        };

        return {
            reliable: {
                machines: Array.from(machinesMap.values()).sort((a, b) =>
                    b.summary.totalGross - a.summary.totalGross
                )
            },
            legacy: includeLegacy ? {
                transactions: legacyTransactions.map(t => ({
                    id: t.id,
                    date: t.paidDate?.toISOString().split('T')[0] || null,
                    grossAmount: t.originalAmount || t.amount,
                    feeAmount: t.feeAmount || 0,
                    netAmount: t.amount,
                    method: t.paymentMethod,
                    referenceType: t.saleId ? 'sale' : (t.serviceOrderId ? 'os' : null),
                    referenceId: t.saleId || t.serviceOrderId
                })),
                summary: legacySummary
            } : null,
            period: { startDate, endDate }
        };
    }
}

/**
 * Unit tests for CardMachineService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    cardMachine: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
    },
    financialTransaction: {
        findMany: vi.fn(),
    },
    sale: {
        findMany: vi.fn(),
    },
    serviceOrder: {
        findMany: vi.fn(),
    },
    payment: {
        findMany: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { CardMachineService } from '../../../src/modules/card-machines/card-machine.service.js';

describe('CardMachineService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('list', () => {
        it('should list card machines', async () => {
            const mockMachines = [
                { id: 'cm-1', name: 'Machine 1', operator: 'operator1' },
                { id: 'cm-2', name: 'Machine 2', operator: 'operator2' },
            ];
            mockPrisma.cardMachine.findMany.mockResolvedValue(mockMachines);

            const result = await CardMachineService.list('store-1');

            expect(result).toEqual(mockMachines);
            expect(mockPrisma.cardMachine.findMany).toHaveBeenCalledWith({
                where: { storeId: 'store-1' },
                take: 100,
                orderBy: { name: 'asc' },
            });
        });

        it('should return empty array when no machines exist', async () => {
            mockPrisma.cardMachine.findMany.mockResolvedValue([]);

            const result = await CardMachineService.list('store-1');

            expect(result).toEqual([]);
        });
    });

    describe('getById', () => {
        it('should return machine when found', async () => {
            const mockMachine = { id: 'cm-1', name: 'Machine 1' };
            mockPrisma.cardMachine.findFirst.mockResolvedValue(mockMachine);

            const result = await CardMachineService.getById('store-1', 'cm-1');

            expect(result).toEqual(mockMachine);
            expect(mockPrisma.cardMachine.findFirst).toHaveBeenCalledWith({
                where: { id: 'cm-1', storeId: 'store-1' },
            });
        });

        it('should throw NotFoundError when machine not found', async () => {
            mockPrisma.cardMachine.findFirst.mockResolvedValue(null);

            await expect(CardMachineService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Card Machine');
        });
    });

    describe('create', () => {
        it('should create card machine', async () => {
            const mockMachine = { id: 'cm-1', name: 'New Machine', operator: 'operator1' };
            mockPrisma.cardMachine.create.mockResolvedValue(mockMachine);

            const result = await CardMachineService.create('store-1', {
                name: 'New Machine',
                operator: 'operator1',
                maxInstallments: 12,
                hasAutoAdvance: true,
                receiveDays: 1,
                debitFee: 2.5,
                credit1xFee: 3.5,
                installmentFees: [1.5, 2.0, 2.5],
                advanceFee: 5.0,
                fixedFee: 1.0,
                isActive: true,
            });

            expect(result).toEqual(mockMachine);
            expect(mockPrisma.cardMachine.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    name: 'New Machine',
                    operator: 'operator1',
                })
            });
        });
    });

    describe('update', () => {
        it('should update card machine', async () => {
            const mockMachine = { id: 'cm-1', name: 'Updated Machine' };
            mockPrisma.cardMachine.findFirst.mockResolvedValue({ id: 'cm-1', name: 'Old Machine' });
            mockPrisma.cardMachine.update.mockResolvedValue(mockMachine);

            const result = await CardMachineService.update('store-1', 'cm-1', {
                name: 'Updated Machine',
            });

            expect(result).toEqual(mockMachine);
            expect(mockPrisma.cardMachine.update).toHaveBeenCalledWith({
                where: { id: 'cm-1' },
                data: expect.objectContaining({
                    name: 'Updated Machine',
                })
            });
        });

        it('should throw NotFoundError when machine not found', async () => {
            mockPrisma.cardMachine.findFirst.mockResolvedValue(null);

            await expect(CardMachineService.update('store-1', 'nonexistent', { name: 'Test' }))
                .rejects.toThrow('Card Machine');
        });

        it('should only update provided fields', async () => {
            mockPrisma.cardMachine.findFirst.mockResolvedValue({ id: 'cm-1', name: 'Old' });
            mockPrisma.cardMachine.update.mockResolvedValue({ id: 'cm-1', name: 'Old', operator: 'new-op' });

            await CardMachineService.update('store-1', 'cm-1', { operator: 'new-op' });

            expect(mockPrisma.cardMachine.update).toHaveBeenCalledWith({
                where: { id: 'cm-1' },
                data: expect.objectContaining({
                    operator: 'new-op',
                    name: undefined,
                })
            });
        });
    });

    describe('simulateFeeLogic', () => {
        it('should calculate debit card fee correctly', () => {
            const machine = {
                debitFee: 2.5,
                credit1xFee: 3.5,
                installmentFees: {},
                hasAutoAdvance: false,
                fixedFee: 0,
            };

            const result = CardMachineService.simulateFeeLogic(machine as any, {
                machineId: 'cm-1',
                amount: 10000,
                method: 'DEBIT_CARD',
                installments: 1,
            });

            expect(result.feePercentage).toBe(2.5);
            expect(result.grossAmount).toBe(10000);
        });

        it('should calculate credit card 1x fee correctly', () => {
            const machine = {
                debitFee: 2.5,
                credit1xFee: 3.5,
                installmentFees: {},
                hasAutoAdvance: false,
                fixedFee: 0,
            };

            const result = CardMachineService.simulateFeeLogic(machine as any, {
                machineId: 'cm-1',
                amount: 10000,
                method: 'CREDIT_CARD',
                installments: 1,
            });

            expect(result.feePercentage).toBe(3.5);
        });

        it('should use installment fee when available', () => {
            const machine = {
                debitFee: 2.5,
                credit1xFee: 3.5,
                installmentFees: { '3': 2.0, '6': 1.8 },
                hasAutoAdvance: false,
                fixedFee: 0,
            };

            const result = CardMachineService.simulateFeeLogic(machine as any, {
                machineId: 'cm-1',
                amount: 10000,
                method: 'CREDIT_CARD',
                installments: 3,
            });

            expect(result.feePercentage).toBe(2.0);
        });

        it('should fall back to credit1xFee when installment fee not available', () => {
            const machine = {
                debitFee: 2.5,
                credit1xFee: 3.5,
                installmentFees: { '3': 2.0 },
                hasAutoAdvance: false,
                fixedFee: 0,
            };

            const result = CardMachineService.simulateFeeLogic(machine as any, {
                machineId: 'cm-1',
                amount: 10000,
                method: 'CREDIT_CARD',
                installments: 6,
            });

            expect(result.feePercentage).toBe(3.5);
        });

        it('should add advance fee when hasAutoAdvance is true', () => {
            const machine = {
                debitFee: 2.5,
                credit1xFee: 3.5,
                installmentFees: {},
                hasAutoAdvance: true,
                advanceFee: 2.0,
                fixedFee: 0,
            };

            const result = CardMachineService.simulateFeeLogic(machine as any, {
                machineId: 'cm-1',
                amount: 10000,
                method: 'DEBIT_CARD',
                installments: 1,
            });

            expect(result.feePercentage).toBe(4.5); // 2.5 + 2.0
        });
    });

    describe('getInsights', () => {
        it('should return insights for active machines', async () => {
            const mockMachines = [
                { id: 'cm-1', name: 'Machine 1', isActive: true, debitFee: 2.5, credit1xFee: 3.5 },
                { id: 'cm-2', name: 'Machine 2', isActive: true, debitFee: 2.0, credit1xFee: 3.0 },
            ];
            mockPrisma.cardMachine.findMany.mockResolvedValue(mockMachines);

            const result = await CardMachineService.getInsights('store-1');

            expect(result.totalMachines).toBe(2);
            expect(result.lowestDebit).toBe(2.0);
            expect(result.highestCredit1x).toBe(3.5);
        });

        it('should return zero values when no active machines', async () => {
            mockPrisma.cardMachine.findMany.mockResolvedValue([]);

            const result = await CardMachineService.getInsights('store-1');

            expect(result.totalMachines).toBe(0);
            expect(result.lowestDebit).toBe(0);
            expect(result.highestCredit1x).toBe(0);
        });

        it('should list machines with auto advance', async () => {
            const mockMachines = [
                { id: 'cm-1', name: 'Machine 1', isActive: true, debitFee: 2.5, credit1xFee: 3.5, hasAutoAdvance: true },
                { id: 'cm-2', name: 'Machine 2', isActive: true, debitFee: 2.0, credit1xFee: 3.0, hasAutoAdvance: false },
            ];
            mockPrisma.cardMachine.findMany.mockResolvedValue(mockMachines);

            const result = await CardMachineService.getInsights('store-1');

            expect(result.withAutoAdvance).toContain('Machine 1');
            expect(result.withAutoAdvance).not.toContain('Machine 2');
        });
    });

    describe('simulateVolume', () => {
        it('should simulate volume across active machines', async () => {
            const mockMachines = [
                { id: 'cm-1', name: 'Machine 1', debitFee: 2.5, credit1xFee: 3.5, installmentFees: {}, hasAutoAdvance: false, fixedFee: 0 },
            ];
            mockPrisma.cardMachine.findMany.mockResolvedValue(mockMachines);

            const result = await CardMachineService.simulateVolume('store-1', {
                volume: 10000,
                creditPercentage: 70,
                installments: 3,
            });

            expect(result).toHaveLength(1);
            expect(result[0].id).toBe('cm-1');
            expect(result[0].name).toBe('Machine 1');
            expect(result[0].cost).toBeGreaterThan(0);
            expect(result[0].net).toBeLessThan(10000);
        });

        it('should return empty when no active machines', async () => {
            mockPrisma.cardMachine.findMany.mockResolvedValue([]);

            const result = await CardMachineService.simulateVolume('store-1', {
                volume: 10000,
                creditPercentage: 50,
                installments: 3,
            });

            expect(result).toHaveLength(0);
        });
    });

    describe('simulateFee', () => {
        it('should simulate fee using machine from database', async () => {
            const mockMachine = {
                id: 'cm-1',
                name: 'Machine 1',
                debitFee: 2.5,
                credit1xFee: 3.5,
                installmentFees: {},
                hasAutoAdvance: false,
                fixedFee: 0,
            };
            mockPrisma.cardMachine.findFirst.mockResolvedValue(mockMachine);

            const result = await CardMachineService.simulateFee('store-1', {
                machineId: 'cm-1',
                amount: 10000,
                method: 'DEBIT_CARD',
                installments: 1,
            });

            expect(result.feePercentage).toBe(2.5);
            expect(result.method).toBe('DEBIT_CARD');
            expect(mockPrisma.cardMachine.findFirst).toHaveBeenCalledWith({
                where: { id: 'cm-1', storeId: 'store-1' },
            });
        });

        it('should throw NotFoundError when machine not found', async () => {
            mockPrisma.cardMachine.findFirst.mockResolvedValue(null);

            await expect(CardMachineService.simulateFee('store-1', {
                machineId: 'nonexistent',
                amount: 10000,
                method: 'DEBIT_CARD',
                installments: 1,
            })).rejects.toThrow('Card Machine');
        });
    });

    describe('getMachineStats', () => {
        it('should return machine statistics for the period', async () => {
            const mockTransactions = [
                {
                    id: 'tx-1',
                    amount: 10000,
                    originalAmount: 10500,
                    feeAmount: 500,
                    machineId: 'cm-1',
                    machineNameSnapshot: 'Machine 1',
                    operatorSnapshot: 'Operator 1',
                    paymentMethod: 'CREDIT_CARD',
                    paidDate: new Date('2026-03-01'),
                },
                {
                    id: 'tx-2',
                    amount: 5000,
                    originalAmount: 5200,
                    feeAmount: 200,
                    machineId: 'cm-1',
                    machineNameSnapshot: 'Machine 1',
                    operatorSnapshot: 'Operator 1',
                    paymentMethod: 'DEBIT_CARD',
                    paidDate: new Date('2026-03-02'),
                },
            ];

            mockPrisma.financialTransaction.findMany
                .mockResolvedValueOnce(mockTransactions) // Current period
                .mockResolvedValueOnce([]); // Previous month

            const result = await CardMachineService.getMachineStats('store-1', '2026-03-01', '2026-03-31');

            expect(result.reliable.totalSold).toBe(15700);
            expect(result.reliable.totalFees).toBe(700);
            expect(result.reliable.totalNet).toBe(15000);
            expect(result.machines).toHaveLength(1);
            expect(result.machines[0].transactionCount).toBe(2);
        });

        it('should handle legacy transactions without machineId', async () => {
            const mockTransactions = [
                {
                    id: 'tx-1',
                    amount: 5000,
                    originalAmount: 5000,
                    feeAmount: 0,
                    machineId: null,
                    machineNameSnapshot: null,
                    operatorSnapshot: null,
                    paymentMethod: 'CREDIT_CARD',
                    paidDate: new Date('2026-03-01'),
                },
            ];

            mockPrisma.financialTransaction.findMany
                .mockResolvedValueOnce(mockTransactions)
                .mockResolvedValueOnce([]);

            const result = await CardMachineService.getMachineStats('store-1', '2026-03-01', '2026-03-31');

            expect(result.legacy.totalSold).toBe(5000);
            expect(result.legacy.hasLegacyData).toBe(true);
            expect(result.machines).toHaveLength(0);
        });

        it('should return zero totals when no transactions', async () => {
            mockPrisma.financialTransaction.findMany
                .mockResolvedValueOnce([])
                .mockResolvedValueOnce([]);

            const result = await CardMachineService.getMachineStats('store-1', '2026-03-01', '2026-03-31');

            expect(result.reliable.totalSold).toBe(0);
            expect(result.reliable.totalFees).toBe(0);
            expect(result.reliable.totalNet).toBe(0);
            expect(result.machines).toHaveLength(0);
        });
    });

    describe('getConciliation', () => {
        it('should return conciliation data for a specific machine', async () => {
            const mockTransactions = [
                {
                    id: 'tx-1',
                    amount: 10000,
                    originalAmount: 10500,
                    feeAmount: 500,
                    feePercentage: 5,
                    machineId: 'cm-1',
                    machineNameSnapshot: 'Machine 1',
                    operatorSnapshot: 'Operator 1',
                    paymentMethod: 'CREDIT_CARD',
                    paidDate: new Date('2026-03-01'),
                    saleId: 'sale-1',
                    serviceOrderId: null,
                },
            ];

            mockPrisma.financialTransaction.findMany
                .mockResolvedValueOnce(mockTransactions); // reliable transactions

            mockPrisma.sale.findMany.mockResolvedValue([{ id: 'sale-1', number: 100 }]);
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.payment.findMany.mockResolvedValue([]);

            const result = await CardMachineService.getConciliation('store-1', {
                machineId: 'cm-1',
                startDate: '2026-03-01',
                endDate: '2026-03-31',
            });

            expect(result.reliable.machines).toHaveLength(1);
            expect(result.reliable.machines[0].transactions).toHaveLength(1);
        });

        it('should include legacy transactions when includeLegacy is true', async () => {
            const mockReliableTransactions = [
                {
                    id: 'tx-1',
                    amount: 10000,
                    originalAmount: 10500,
                    feeAmount: 500,
                    feePercentage: 5,
                    machineId: 'cm-1',
                    machineNameSnapshot: 'Machine 1',
                    operatorSnapshot: 'Operator 1',
                    paymentMethod: 'CREDIT_CARD',
                    paidDate: new Date('2026-03-01'),
                    saleId: null,
                    serviceOrderId: null,
                },
            ];

            const mockLegacyTransactions = [
                {
                    id: 'tx-2',
                    amount: 5000,
                    originalAmount: 5000,
                    feeAmount: 0,
                    paymentMethod: 'CREDIT_CARD',
                    paidDate: new Date('2026-03-01'),
                    saleId: null,
                    serviceOrderId: null,
                },
            ];

            mockPrisma.financialTransaction.findMany
                .mockResolvedValueOnce(mockReliableTransactions)
                .mockResolvedValueOnce(mockLegacyTransactions);

            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.payment.findMany.mockResolvedValue([]);

            const result = await CardMachineService.getConciliation('store-1', {
                startDate: '2026-03-01',
                endDate: '2026-03-31',
                includeLegacy: true,
            });

            expect(result.legacy).not.toBeNull();
            expect(result.legacy?.transactions).toHaveLength(1);
        });

        it('should not include legacy when includeLegacy is false', async () => {
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);

            const result = await CardMachineService.getConciliation('store-1', {
                startDate: '2026-03-01',
                endDate: '2026-03-31',
                includeLegacy: false,
            });

            expect(result.legacy).toBeNull();
        });
    });
});

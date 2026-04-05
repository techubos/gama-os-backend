/**
 * Unit tests for CashRegisterService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    cashRegister: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
    },
    cashMovement: {
        create: vi.fn(),
    },
    financialTransaction: {
        create: vi.fn(),
    },
    serviceOrder: {
        findMany: vi.fn(),
    },
    $transaction: vi.fn(),
}));

const mockAuditService = vi.hoisted(() => ({
    log: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: mockAuditService,
}));

import { CashRegisterService } from '../../../src/modules/cash-registers/cash-register.service.js';

describe('CashRegisterService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('listAll', () => {
        it('should list all cash registers for a store', async () => {
            const mockRegisters = [
                {
                    id: 'cr-1',
                    storeId: 'store-1',
                    status: 'CLOSED',
                    openingBalance: 100,
                    summary: { totalIn: 500, totalOut: 50, expectedBalance: 550, countedBalance: 550, difference: 0 },
                    movements: []
                },
            ];
            mockPrisma.cashRegister.findMany.mockResolvedValue(mockRegisters);

            const result = await CashRegisterService.listAll('store-1');

            expect(result).toHaveLength(1);
            expect(mockPrisma.cashRegister.findMany).toHaveBeenCalledWith({
                where: { storeId: 'store-1' },
                take: 100,
                orderBy: { openedAt: 'desc' },
                include: { movements: { orderBy: { createdAt: 'asc' }, take: 200 } },
            });
        });

        it('should calculate summary for open registers', async () => {
            const mockRegisters = [{
                id: 'cr-1',
                storeId: 'store-1',
                status: 'OPEN',
                openingBalance: 100,
                summary: null,
                movements: [
                    { type: 'IN', amount: 50 },
                    { type: 'IN', amount: 30 },
                    { type: 'OUT', amount: 20 },
                ]
            }];
            mockPrisma.cashRegister.findMany.mockResolvedValue(mockRegisters);

            const result = await CashRegisterService.listAll('store-1');

            expect(result[0].summary.totalIn).toBe(80);
            expect(result[0].summary.totalOut).toBe(20);
            expect(result[0].summary.expectedBalance).toBe(160);
        });

        it('should return empty array when no registers exist', async () => {
            mockPrisma.cashRegister.findMany.mockResolvedValue([]);

            const result = await CashRegisterService.listAll('store-1');

            expect(result).toEqual([]);
        });
    });

    describe('getInsights', () => {
        it('should return insights from closed registers', async () => {
            const mockRegisters = [
                { id: 'cr-1', summary: { totalIn: 500, totalOut: 50, expectedBalance: 450, countedBalance: 450, difference: 0 }, difference: 0 },
                { id: 'cr-2', summary: { totalIn: 300, totalOut: 30, expectedBalance: 270, countedBalance: 280, difference: 10 }, difference: 10 },
            ];
            mockPrisma.cashRegister.findMany.mockResolvedValue(mockRegisters);

            const result = await CashRegisterService.getInsights('store-1');

            expect(result.totalSales).toBe(800);
            expect(result.avgDaily).toBe(400);
            expect(result.bestRegisterTotal).toBe(500);
            expect(result.count).toBe(2);
        });

        it('should return zero values when no closed registers', async () => {
            mockPrisma.cashRegister.findMany.mockResolvedValue([]);

            const result = await CashRegisterService.getInsights('store-1');

            expect(result.totalSales).toBe(0);
            expect(result.avgDaily).toBe(0);
            expect(result.bestRegisterTotal).toBe(0);
            expect(result.count).toBe(0);
        });
    });

    describe('getCurrent', () => {
        it('should return current open register for operator', async () => {
            const mockRegister = {
                id: 'cr-1',
                storeId: 'store-1',
                operatorId: 'op-1',
                status: 'OPEN',
                openingBalance: 100,
                movements: [
                    { type: 'IN', amount: 50, method: 'CASH' },
                    { type: 'OUT', amount: 10, method: 'CASH' },
                ]
            };
            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);

            const result = await CashRegisterService.getCurrent('store-1', 'op-1');

            expect(result).not.toBeNull();
            expect(result?.liveSummary.totalIn).toBe(50);
            expect(result?.liveSummary.totalOut).toBe(10);
            expect(result?.liveSummary.expectedBalance).toBe(140);
        });

        it('should return null when no open register', async () => {
            mockPrisma.cashRegister.findFirst.mockResolvedValue(null);

            const result = await CashRegisterService.getCurrent('store-1', 'op-1');

            expect(result).toBeNull();
        });
    });

    describe('getPendingWarnings', () => {
        it('should return warnings for pending payments', async () => {
            mockPrisma.serviceOrder.findMany
                .mockResolvedValueOnce([{ id: 'os-1', osNumber: 123 }])
                .mockResolvedValue([]);

            const result = await CashRegisterService.getPendingWarnings('store-1', 'op-1');

            expect(result).toHaveLength(1);
            expect(result[0].type).toBe('OS_PENDING_PAYMENT');
        });

        it('should return empty array when no warnings', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);

            const result = await CashRegisterService.getPendingWarnings('store-1', 'op-1');

            expect(result).toEqual([]);
        });
    });

    describe('open', () => {
        it('should open a new cash register', async () => {
            mockPrisma.cashRegister.findFirst.mockResolvedValue(null);
            const mockCreated = {
                id: 'cr-1',
                storeId: 'store-1',
                operatorId: 'op-1',
                openingBalance: 100,
                status: 'OPEN'
            };
            mockPrisma.cashRegister.create.mockResolvedValue(mockCreated);

            const result = await CashRegisterService.open('store-1', 'op-1', { openingBalance: 100 });

            expect(result).toEqual(mockCreated);
            expect(mockPrisma.cashRegister.create).toHaveBeenCalledWith({
                data: {
                    storeId: 'store-1',
                    operatorId: 'op-1',
                    openingBalance: 100,
                    openingNote: undefined,
                    status: 'OPEN',
                }
            });
        });

        it('should throw ConflictError if register already open', async () => {
            mockPrisma.cashRegister.findFirst.mockResolvedValue({ id: 'existing', movements: [] });

            await expect(CashRegisterService.open('store-1', 'op-1', { openingBalance: 100 }))
                .rejects.toThrow('Este operador já possui um caixa aberto');
        });
    });

    describe('addMovement', () => {
        it('should add a cash movement', async () => {
            const mockMovement = { id: 'mov-1', amount: 50, type: 'IN' };

            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.cashRegister.findFirst.mockResolvedValue({ id: 'cr-1', status: 'OPEN' });
            mockPrisma.cashMovement.create.mockResolvedValue(mockMovement);
            mockPrisma.financialTransaction.create.mockResolvedValue({});

            const result = await CashRegisterService.addMovement('store-1', 'op-1', {
                type: 'IN',
                amount: 50,
                reason: 'Venda',
            });

            expect(result).toEqual(mockMovement);
            expect(mockAuditService.log).toHaveBeenCalled();
        });

        it('should throw NotFoundError if no register open', async () => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.cashRegister.findFirst.mockResolvedValue(null);

            await expect(CashRegisterService.addMovement('store-1', 'op-1', {
                type: 'IN',
                amount: 50,
                reason: 'Test',
            })).rejects.toThrow('Nenhum caixa aberto');
        });
    });

    describe('close', () => {
        it('should close a cash register', async () => {
            const mockRegister = {
                id: 'cr-1',
                status: 'OPEN',
                openingBalance: 100,
                movements: [{ type: 'IN', amount: 50 }, { type: 'OUT', amount: 10 }],
            };
            const mockClosed = { ...mockRegister, status: 'CLOSED', closedAt: new Date() };

            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.cashRegister.update.mockResolvedValue(mockClosed);
            mockPrisma.financialTransaction.create.mockResolvedValue({});

            const result = await CashRegisterService.close('store-1', 'op-1', {
                countedBalance: 140,
                closingNote: 'Ok',
            });

            expect(result.status).toBe('CLOSED');
            expect(mockAuditService.log).toHaveBeenCalled();
        });

        it('should throw NotFoundError if no register open', async () => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.cashRegister.findFirst.mockResolvedValue(null);

            await expect(CashRegisterService.close('store-1', 'op-1', { countedBalance: 100 }))
                .rejects.toThrow('Nenhum caixa aberto');
        });

        it('should require difference reason when difference > R$ 1', async () => {
            // Test scenario: expected = 150, counted = 200, difference = 50 (not > 100 cents threshold)
            // Test scenario: expected = 150, counted = 300, difference = 150 > 100 threshold
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.cashRegister.findFirst.mockResolvedValue({
                id: 'cr-1',
                status: 'OPEN',
                openingBalance: 100,
                movements: [{ type: 'IN', amount: 50 }], // totalIn = 50, expected = 150
            });
            mockPrisma.cashRegister.update.mockResolvedValue({});

            // difference = 300 - 150 = 150 > 100 cents threshold
            await expect(CashRegisterService.close('store-1', 'op-1', {
                countedBalance: 300,
                closingNote: 'Test',
            })).rejects.toThrow('Diferença maior que R$ 1,00 exige motivo obrigatório');
        });
    });
});

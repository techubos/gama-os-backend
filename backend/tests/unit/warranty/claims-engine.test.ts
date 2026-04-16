/**
 * Unit tests for ClaimsEngine (warranty_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockTx = vi.hoisted(() => ({
    warranty: {
        findFirst: vi.fn(),
        update: vi.fn(),
    },
    warrantyClaim: {
        create: vi.fn(),
    },
    transactionCategory: {
        findFirst: vi.fn(),
        create: vi.fn(),
    },
    financialTransaction: {
        create: vi.fn(),
    },
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockTx,
}));

import { ClaimsEngine } from '../../../src/modules/warranty_engine/engines/claims.engine.js';

describe('ClaimsEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('addClaim', () => {
        it('should throw error when warranty not found', async () => {
            mockTx.warranty.findFirst.mockResolvedValue(null);

            await expect(ClaimsEngine.addClaim('store-1', 'nonexistent', {
                reason: 'Broken screen'
            })).rejects.toThrow('Garantia não encontrada');
        });

        it('should throw error when warranty is not active', async () => {
            mockTx.warranty.findFirst.mockResolvedValue({
                id: 'w-1',
                status: 'EXPIRED'
            });

            await expect(ClaimsEngine.addClaim('store-1', 'w-1', {
                reason: 'Broken screen'
            })).rejects.toThrow('Garantia não está ativa');
        });

        it('should create claim and update warranty', async () => {
            mockTx.warranty.findFirst.mockResolvedValue({
                id: 'w-1',
                status: 'ACTIVE',
                description: 'Warranty 1'
            });

            mockTx.warrantyClaim.create.mockResolvedValue({
                id: 'claim-1',
                warrantyId: 'w-1',
                reason: 'Broken screen'
            });

            mockTx.warranty.update.mockResolvedValue({});

            mockTx.transactionCategory.findFirst.mockResolvedValue({
                id: 'cat-1',
                name: 'Custos de Garantia'
            });

            mockTx.financialTransaction.create.mockResolvedValue({});

            mockTx.$transaction.mockImplementation(async (callback) => {
                // $executeRaw precisa resolver para que o código possa continuar
                mockTx.$executeRaw.mockResolvedValue([]);
                return callback(mockTx);
            });

            const result = await ClaimsEngine.addClaim('store-1', 'w-1', {
                reason: 'Broken screen',
                cost: 500
            });

            expect(result.id).toBe('claim-1');
            expect(mockTx.warranty.update).toHaveBeenCalledWith({
                where: { id: 'w-1', storeId: 'store-1' },
                data: {
                    claimsCount: { increment: 1 },
                    totalCost: { increment: 500 },
                    status: 'CLAIMED'
                }
            });
        });

        it('should create financial transaction when cost > 0', async () => {
            mockTx.warranty.findFirst.mockResolvedValue({
                id: 'w-1',
                status: 'ACTIVE',
                description: 'Warranty 1'
            });

            mockTx.warrantyClaim.create.mockResolvedValue({
                id: 'claim-1',
                warrantyId: 'w-1'
            });

            mockTx.warranty.update.mockResolvedValue({});

            mockTx.transactionCategory.findFirst.mockResolvedValue({
                id: 'cat-1',
                name: 'Custos de Garantia'
            });

            mockTx.financialTransaction.create.mockResolvedValue({});

            mockTx.$transaction.mockImplementation(async (callback) => {
                // $executeRaw precisa resolver para que o código possa continuar
                mockTx.$executeRaw.mockResolvedValue([]);
                return callback(mockTx);
            });

            await ClaimsEngine.addClaim('store-1', 'w-1', {
                reason: 'Broken screen',
                cost: 500
            });

            expect(mockTx.transactionCategory.findFirst).toHaveBeenCalledWith({
                where: { storeId: 'store-1', name: 'Custos de Garantia', type: 'OUT' }
            });
            expect(mockTx.financialTransaction.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    type: 'OUT',
                    status: 'PAID',
                    amount: 500,
                    description: expect.stringContaining('Broken screen')
                })
            });
        });

        it('should create category if not exists', async () => {
            mockTx.warranty.findFirst.mockResolvedValue({
                id: 'w-1',
                status: 'ACTIVE',
                description: 'Warranty 1'
            });

            mockTx.warrantyClaim.create.mockResolvedValue({
                id: 'claim-1',
                warrantyId: 'w-1'
            });

            mockTx.warranty.update.mockResolvedValue({});

            mockTx.transactionCategory.findFirst.mockResolvedValue(null);
            mockTx.transactionCategory.create.mockResolvedValue({
                id: 'new-cat-1',
                name: 'Custos de Garantia'
            });

            mockTx.financialTransaction.create.mockResolvedValue({});

            mockTx.$transaction.mockImplementation(async (callback) => {
                // $executeRaw precisa resolver para que o código possa continuar
                mockTx.$executeRaw.mockResolvedValue([]);
                return callback(mockTx);
            });

            await ClaimsEngine.addClaim('store-1', 'w-1', {
                reason: 'Broken screen',
                cost: 500
            });

            expect(mockTx.transactionCategory.create).toHaveBeenCalledWith({
                data: {
                    storeId: 'store-1',
                    name: 'Custos de Garantia',
                    type: 'OUT'
                }
            });
        });

        it('should not create financial transaction when cost is 0', async () => {
            mockTx.warranty.findFirst.mockResolvedValue({
                id: 'w-1',
                status: 'ACTIVE',
                description: 'Warranty 1'
            });

            mockTx.warrantyClaim.create.mockResolvedValue({
                id: 'claim-1',
                warrantyId: 'w-1'
            });

            mockTx.warranty.update.mockResolvedValue({});

            mockTx.$transaction.mockImplementation(async (callback) => {
                // $executeRaw precisa resolver para que o código possa continuar
                mockTx.$executeRaw.mockResolvedValue([]);
                return callback(mockTx);
            });

            await ClaimsEngine.addClaim('store-1', 'w-1', {
                reason: 'No cost claim',
                cost: 0
            });

            expect(mockTx.transactionCategory.findFirst).not.toHaveBeenCalled();
            expect(mockTx.financialTransaction.create).not.toHaveBeenCalled();
        });
    });
});

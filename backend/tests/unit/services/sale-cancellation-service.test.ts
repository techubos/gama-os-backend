/**
 * Unit tests for SaleCancellationService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    sale: {
        findFirst: vi.fn(),
        update: vi.fn(),
    },
    product: {
        findFirst: vi.fn(),
    },
    stockMovement: {
        create: vi.fn(),
    },
    financialTransaction: {
        updateMany: vi.fn(),
    },
    cashMovement: {
        updateMany: vi.fn(),
    },
    $transaction: vi.fn((callback) => callback(mockPrisma)),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/services/commission-engine.js', () => ({
    CommissionEngine: {
        cancel: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/modules/warranty_engine/engines/lifecycle.engine.js', () => ({
    LifecycleEngine: {
        voidBySale: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/events/event-bus.js', () => ({
    EventBus: {
        emit: vi.fn(),
    },
    SystemEvents: {
        SALE_CANCELLED: 'SALE_CANCELLED',
    },
}));

import { SaleCancellationService } from '../../../src/modules/sales/sale-cancellation.service.js';

describe('SaleCancellationService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('cancel', () => {
        it('should throw NotFoundError when sale not found', async () => {
            mockPrisma.sale.findFirst.mockResolvedValue(null);

            await expect(SaleCancellationService.cancel('store-1', 'nonexistent', 'user-1'))
                .rejects.toThrow('Sale');
        });

        it('should throw error when sale already cancelled', async () => {
            mockPrisma.sale.findFirst.mockResolvedValue({
                id: 'sale-1',
                status: 'CANCELLED',
            });

            await expect(SaleCancellationService.cancel('store-1', 'sale-1', 'user-1'))
                .rejects.toThrow('Sale is already cancelled');
        });

        it('should cancel sale successfully', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 123,
                status: 'COMPLETED',
                netAmount: 10000,
                costAmount: 5000,
                items: [{ productId: 'prod-1', quantity: 2 }],
            };
            const mockProduct = {
                id: 'prod-1',
                costPrice: 2500,
            };

            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.sale.update.mockResolvedValue({ ...mockSale, status: 'CANCELLED' });
            mockPrisma.product.findFirst.mockResolvedValue(mockProduct);
            mockPrisma.stockMovement.create.mockResolvedValue({ id: 'mov-1' });
            mockPrisma.financialTransaction.updateMany.mockResolvedValue({ count: 1 });
            mockPrisma.cashMovement.updateMany.mockResolvedValue({ count: 1 });

            const result = await SaleCancellationService.cancel('store-1', 'sale-1', 'user-1');

            expect(result.status).toBe('CANCELLED');
            expect(mockPrisma.sale.update).toHaveBeenCalledWith({
                where: { id: 'sale-1', storeId: 'store-1' },
                data: { status: 'CANCELLED' },
            });
        });

        it('should create stock movements for reversal', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 123,
                status: 'COMPLETED',
                netAmount: 10000,
                costAmount: 5000,
                items: [
                    { productId: 'prod-1', quantity: 2 },
                    { productId: 'prod-2', quantity: 1 },
                ],
            };
            const mockProduct1 = { id: 'prod-1', costPrice: 2500 };
            const mockProduct2 = { id: 'prod-2', costPrice: 3000 };

            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.sale.update.mockResolvedValue({ ...mockSale, status: 'CANCELLED' });
            mockPrisma.product.findFirst
                .mockResolvedValueOnce(mockProduct1)
                .mockResolvedValueOnce(mockProduct2);
            mockPrisma.stockMovement.create.mockResolvedValue({ id: 'mov-1' });
            mockPrisma.financialTransaction.updateMany.mockResolvedValue({ count: 1 });
            mockPrisma.cashMovement.updateMany.mockResolvedValue({ count: 1 });

            await SaleCancellationService.cancel('store-1', 'sale-1', 'user-1');

            expect(mockPrisma.stockMovement.create).toHaveBeenCalledTimes(2);
            expect(mockPrisma.stockMovement.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    productId: 'prod-1',
                    type: 'ENTRY',
                    quantity: 2,
                    costPrice: 2500,
                    referenceId: 'sale-1',
                    reason: 'Estorno de Venda #123',
                    operatorId: 'user-1',
                }),
            });
        });

        it('should cancel financial transactions', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 123,
                status: 'COMPLETED',
                netAmount: 10000,
                costAmount: 5000,
                items: [],
            };

            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.sale.update.mockResolvedValue({ ...mockSale, status: 'CANCELLED' });
            mockPrisma.financialTransaction.updateMany.mockResolvedValue({ count: 2 });
            mockPrisma.cashMovement.updateMany.mockResolvedValue({ count: 0 });

            await SaleCancellationService.cancel('store-1', 'sale-1', 'user-1');

            expect(mockPrisma.financialTransaction.updateMany).toHaveBeenCalledWith({
                where: { saleId: 'sale-1', storeId: 'store-1' },
                data: { status: 'CANCELLED' },
            });
        });

        it('should cancel cash movements', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 123,
                status: 'COMPLETED',
                netAmount: 10000,
                costAmount: 5000,
                items: [],
            };

            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.sale.update.mockResolvedValue({ ...mockSale, status: 'CANCELLED' });
            mockPrisma.financialTransaction.updateMany.mockResolvedValue({ count: 0 });
            mockPrisma.cashMovement.updateMany.mockResolvedValue({ count: 1 });

            await SaleCancellationService.cancel('store-1', 'sale-1', 'user-1');

            expect(mockPrisma.cashMovement.updateMany).toHaveBeenCalledWith({
                where: { referenceId: 'sale-1', storeId: 'store-1' },
                data: { status: 'CANCELLED', reason: '[ESTORNADA] Venda #123' },
            });
        });

        it('should call CommissionEngine.cancel', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 123,
                status: 'COMPLETED',
                netAmount: 10000,
                costAmount: 5000,
                items: [],
            };

            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.sale.update.mockResolvedValue({ ...mockSale, status: 'CANCELLED' });
            mockPrisma.financialTransaction.updateMany.mockResolvedValue({ count: 0 });
            mockPrisma.cashMovement.updateMany.mockResolvedValue({ count: 0 });

            await SaleCancellationService.cancel('store-1', 'sale-1', 'user-1');

            const { CommissionEngine } = await import('../../../src/services/commission-engine.js');
            expect(CommissionEngine.cancel).toHaveBeenCalledWith(
                expect.anything(),
                'store-1',
                { saleId: 'sale-1' }
            );
        });

        it('should call LifecycleEngine.voidBySale', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 123,
                status: 'COMPLETED',
                netAmount: 10000,
                costAmount: 5000,
                items: [],
            };

            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.sale.update.mockResolvedValue({ ...mockSale, status: 'CANCELLED' });
            mockPrisma.financialTransaction.updateMany.mockResolvedValue({ count: 0 });
            mockPrisma.cashMovement.updateMany.mockResolvedValue({ count: 0 });

            await SaleCancellationService.cancel('store-1', 'sale-1', 'user-1');

            const { LifecycleEngine } = await import('../../../src/modules/warranty_engine/engines/lifecycle.engine.js');
            expect(LifecycleEngine.voidBySale).toHaveBeenCalledWith('store-1', 'sale-1');
        });

        it('should emit SALE_CANCELLED event', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 123,
                status: 'COMPLETED',
                netAmount: 10000,
                costAmount: 5000,
                items: [{ productId: 'prod-1', quantity: 2 }],
            };

            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.sale.update.mockResolvedValue({ ...mockSale, status: 'CANCELLED' });
            mockPrisma.product.findFirst.mockResolvedValue({ id: 'prod-1', costPrice: 2500 });
            mockPrisma.stockMovement.create.mockResolvedValue({ id: 'mov-1' });
            mockPrisma.financialTransaction.updateMany.mockResolvedValue({ count: 0 });
            mockPrisma.cashMovement.updateMany.mockResolvedValue({ count: 0 });

            await SaleCancellationService.cancel('store-1', 'sale-1', 'user-1');

            const { EventBus, SystemEvents } = await import('../../../src/events/event-bus.js');
            expect(EventBus.emit).toHaveBeenCalledWith(SystemEvents.SALE_CANCELLED, {
                storeId: 'store-1',
                saleId: 'sale-1',
                netAmount: 10000,
                costAmount: 5000,
                items: mockSale.items,
                userId: 'user-1',
            });
        });
    });
});

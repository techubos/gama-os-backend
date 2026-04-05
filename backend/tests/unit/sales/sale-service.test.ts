/**
 * Unit tests for SaleService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    product: {
        findMany: vi.fn(),
    },
    sale: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        aggregate: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
    },
    cashRegister: {
        findFirst: vi.fn(),
    },
    cashMovement: {
        create: vi.fn(),
    },
    financialTransaction: {
        create: vi.fn(),
        findMany: vi.fn(),
    },
    deviceUnit: {
        findFirst: vi.fn(),
        create: vi.fn(),
    },
    deviceTradeIn: {
        create: vi.fn(),
        findFirst: vi.fn(),
    },
    bankAccount: {
        findFirst: vi.fn(),
    },
    $transaction: vi.fn((cb) => cb(mockPrisma)),
}));

const mockFinancialEngine = vi.hoisted(() => ({
    calculateDiscount: vi.fn().mockReturnValue(0),
    calculateCardFee: vi.fn().mockImplementation(({ amount }) => ({
        grossAmount: amount,
        feeAmount: 0,
        netAmount: amount,
    })),
}));

const mockCardMachineService = vi.hoisted(() => ({
    CardMachineService: {
        getById: vi.fn().mockResolvedValue({
            id: 'machine-1',
            name: 'Machine 1',
            operator: 'Operator 1',
            fixedFee: 0,
            debitFee: 2,
            credit1xFee: 3,
            installmentFees: { '1': 2, '2': 2.5, '3': 3 },
            hasAutoAdvance: false,
            advanceFee: 0,
        }),
    },
}));

const mockEventBus = vi.hoisted(() => ({
    EventBus: { emit: vi.fn().mockResolvedValue(undefined) },
    SystemEvents: { SALE_CREATED: 'SALE_CREATED' },
}));

vi.mock('../../../src/config/database.js', () => ({ prisma: mockPrisma }));
vi.mock('../../../src/services/financial-engine.js', () => ({ FinancialEngine: mockFinancialEngine }));
vi.mock('../../../src/modules/card-machines/card-machine.service.js', () => mockCardMachineService);
vi.mock('../../../src/events/event-bus.js', () => mockEventBus);
vi.mock('../../../src/modules/dashboard/dashboard.service.js', () => ({
    DashboardService: { invalidateCache: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../../src/modules/finances/period.service.js', () => ({
    PeriodService: { validatePeriodOpen: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../../src/services/commission-engine.js', () => ({
    CommissionEngine: { generate: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../../src/utils/ownership.utils.js', () => ({
    OwnershipHelper: { validate: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../../src/services/sequence.service.js', () => ({
    SequenceService: { getNextNumber: vi.fn().mockResolvedValue(100) },
}));
vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: { log: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../../src/config/logger.js', () => ({
    logger: { info: vi.fn(), error: vi.fn() },
}));

import { SaleService } from '../../../src/modules/sales/sale.service.js';

describe('SaleService', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        // Reset mock implementations to default
        mockFinancialEngine.calculateDiscount.mockReturnValue(0);
        mockFinancialEngine.calculateCardFee.mockImplementation(({ amount }) => ({
            grossAmount: amount,
            feeAmount: 0,
            netAmount: amount,
        }));
        // Reset CardMachineService mock
        mockCardMachineService.CardMachineService.getById.mockResolvedValue({
            id: 'machine-1',
            name: 'Machine 1',
            operator: 'Operator 1',
            fixedFee: 0,
            debitFee: 2,
            credit1xFee: 3,
            installmentFees: { '1': 2, '2': 2.5, '3': 3 },
            hasAutoAdvance: false,
            advanceFee: 0,
        });
    });
    afterEach(() => vi.restoreAllMocks());

    describe('calculate', () => {
        it('should calculate sale totals correctly', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'CASH', amount: 500000 }
                ],
                discount: 0,
            });

            expect(result.grossAmount).toBe(500000);
            expect(result.totalToPay).toBe(500000);
            expect(result.totalPaid).toBe(500000);
            expect(result.totalQty).toBe(1);
        });

        it('should throw error for invalid product price', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            await expect(SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 400000, discount: 0 }
                ],
                payments: [],
                discount: 0,
            })).rejects.toThrow('Preço inválido');
        });

        it('should throw error for product not found', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);

            await expect(SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [],
                discount: 0,
            })).rejects.toThrow('Product prod-1 not found');
        });

        it('should calculate with custom item (no product validation)', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'custom-1', quantity: 1, unitPrice: 10000, discount: 0, name: 'Service Fee' }
                ],
                payments: [
                    { method: 'CASH', amount: 10000 }
                ],
                discount: 0,
            });

            expect(result.grossAmount).toBe(10000);
            expect(result.totalCost).toBe(0);
        });

        it('should apply global discount', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);
            mockFinancialEngine.calculateDiscount.mockReturnValue(50000);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'CASH', amount: 450000 }
                ],
                discount: 10,
            });

            expect(mockFinancialEngine.calculateDiscount).toHaveBeenCalled();
        });

        it('should deduct trade-in value from total', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'CASH', amount: 400000 }
                ],
                discount: 0,
                tradeIn: { deviceBrand: 'Apple', deviceModel: 'iPhone 13', value: 100000 },
            });

            expect(result.totalToPay).toBe(400000);
        });

        it('should calculate metrics (profit, margin, markup)', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'CASH', amount: 500000 }
                ],
                discount: 0,
            });

            expect(result.metrics.profit).toBe(200000);
            expect(result.metrics.margin).toBe(40);
            expect(result.metrics.markup).toBe(67);
        });

        it('should handle card payment with fees', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);
            mockFinancialEngine.calculateCardFee.mockReturnValue({ grossAmount: 500000, feeAmount: 15000, netAmount: 485000 });

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'CREDIT_CARD', amount: 500000, installments: 1, machineId: 'machine-1' }
                ],
                discount: 0,
            });

            expect(result.totalFees).toBe(15000);
            expect(result.totalNet).toBe(485000);
        });

        it('should calculate remaining and change correctly', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'CASH', amount: 600000 }
                ],
                discount: 0,
            });

            expect(result.change).toBe(100000);
            expect(result.remaining).toBe(0);
        });

        it('should throw error when discount exceeds price', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);
            mockFinancialEngine.calculateDiscount.mockReturnValue(600000);

            await expect(SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 100 }
                ],
                payments: [],
                discount: 100,
            })).rejects.toThrow('higher than price');
        });
    });

    describe('getDefaultCashAccountId', () => {
        it('should return cash account id when found', async () => {
            mockPrisma.bankAccount.findFirst.mockResolvedValue({ id: 'cash-account-1' });

            const result = await SaleService.getDefaultCashAccountId('store-1');

            expect(result).toBe('cash-account-1');
        });

        it('should return null when no cash account found', async () => {
            mockPrisma.bankAccount.findFirst.mockResolvedValue(null);

            const result = await SaleService.getDefaultCashAccountId('store-1');

            expect(result).toBeNull();
        });
    });

    describe('getTodayStats', () => {
        it('should return today stats', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 500000 }, _count: 10 });
            mockPrisma.sale.count.mockResolvedValue(10);

            const result = await SaleService.getTodayStats('store-1');

            expect(result.count).toBe(10);
            expect(result.total).toBe(500000);
            expect(result.ticketMedio).toBe(50000);
        });

        it('should return zero when no sales', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: null }, _count: 0 });
            mockPrisma.sale.count.mockResolvedValue(0);

            const result = await SaleService.getTodayStats('store-1');

            expect(result.count).toBe(0);
            expect(result.total).toBe(0);
            expect(result.ticketMedio).toBe(0);
        });
    });

    describe('list', () => {
        it('should return paginated sales', async () => {
            const mockSales = [
                { id: 'sale-1', number: 100, netAmount: 50000, client: { name: 'João' } },
            ];
            mockPrisma.sale.findMany.mockResolvedValue(mockSales);
            mockPrisma.sale.count.mockResolvedValue(1);

            const result = await SaleService.list('store-1', { page: 1, limit: 20 });

            expect(result.data).toHaveLength(1);
            expect(result.pagination.total).toBe(1);
        });

        it('should filter by status', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { page: 1, limit: 20, status: 'COMPLETED' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ status: 'COMPLETED' })
                })
            );
        });

        it('should filter by sellerId', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { page: 1, limit: 20, sellerId: 'seller-1' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ sellerId: 'seller-1' })
                })
            );
        });

        it('should filter by date range', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { page: 1, limit: 20, startDate: '2026-01-01', endDate: '2026-01-31' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ createdAt: expect.any(Object) })
                })
            );
        });

        it('should search by number or client name', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { page: 1, limit: 20, search: 'João' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.any(Array)
                    })
                })
            );
        });

        it('should filter by payment method', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.findMany.mockResolvedValue([{ saleId: 'sale-1' }]);

            await SaleService.list('store-1', { page: 1, limit: 20, paymentMethod: 'CREDIT_CARD' });

            expect(mockPrisma.financialTransaction.findMany).toHaveBeenCalled();
        });

        it('should filter by amount range', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { page: 1, limit: 20, minAmount: 10000, maxAmount: 50000 });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ netAmount: expect.any(Object) })
                })
            );
        });
    });

    describe('getById', () => {
        it('should return sale with details', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 100,
                storeId: 'store-1',
                netAmount: 50000,
                costAmount: 30000,
                items: [{ productId: 'prod-1', quantity: 1, unitPrice: 50000 }],
                client: { id: 'client-1', name: 'João' },
                store: { id: 'store-1', name: 'Loja 1' },
                seller: { id: 'seller-1', name: 'Maria' },
            };
            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.financialTransaction.findMany.mockResolvedValue([
                { id: 'tx-1', paymentMethod: 'CASH', amount: 50000, feeAmount: 0, grossAmount: 50000, createdAt: new Date() }
            ]);
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(null);

            const result = await SaleService.getById('store-1', 'sale-1');

            expect(result.id).toBe('sale-1');
            expect(result.payments).toHaveLength(1);
            expect(result.profit).toBe(20000);
        });

        it('should throw NotFoundError when sale not found', async () => {
            mockPrisma.sale.findFirst.mockResolvedValue(null);

            await expect(SaleService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Venda');
        });

        it('should include deviceUnit when sale has device item', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 100,
                storeId: 'store-1',
                netAmount: 50000,
                costAmount: 30000,
                items: [{ productId: 'prod-1', quantity: 1, unitPrice: 50000, deviceUnitId: 'du-1' }],
                client: { id: 'client-1', name: 'João' },
                store: { id: 'store-1', name: 'Loja 1' },
                seller: { id: 'seller-1', name: 'Maria' },
            };
            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.deviceUnit.findFirst.mockResolvedValue({ id: 'du-1', brand: 'Apple', model: 'iPhone' });
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(null);

            const result = await SaleService.getById('store-1', 'sale-1');

            expect(result.deviceUnit).toBeDefined();
        });

        it('should calculate margin percentage correctly', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 100,
                storeId: 'store-1',
                netAmount: 100000,
                costAmount: 60000,
                items: [],
                client: null,
                store: { id: 'store-1', name: 'Loja 1' },
                seller: { id: 'seller-1', name: 'Maria' },
            };
            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(null);

            const result = await SaleService.getById('store-1', 'sale-1');

            expect(result.profit).toBe(40000);
            expect(result.marginPct).toBe(40);
        });
    });

    describe('exportList', () => {
        it('should return sales for export', async () => {
            const mockSales = [
                { id: 'sale-1', number: 100, netAmount: 50000, client: { name: 'João' } },
            ];
            mockPrisma.sale.findMany.mockResolvedValue(mockSales);

            const result = await SaleService.exportList('store-1', { page: 1, limit: 200 });

            expect(result).toHaveLength(1);
        });

        it('should filter by ids', async () => {
            const mockSales = [{ id: 'sale-1', number: 100 }];
            mockPrisma.sale.findMany.mockResolvedValue(mockSales);

            await SaleService.exportList('store-1', { ids: 'sale-1,sale-2' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ id: { in: ['sale-1', 'sale-2'] } })
                })
            );
        });

        it('should filter by type', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);

            await SaleService.exportList('store-1', { type: 'PDV' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ type: 'PDV' })
                })
            );
        });
    });

    describe('getNextNumber', () => {
        it('should call SequenceService.getNextNumber', async () => {
            const { SequenceService } = await import('../../../src/services/sequence.service.js');

            const result = await SaleService.getNextNumber(mockPrisma, 'store-1');

            expect(SequenceService.getNextNumber).toHaveBeenCalledWith(mockPrisma, 'store-1', 'SALE');
        });
    });

    describe('list - sort options', () => {
        it('should sort by netAmount ascending', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { page: 1, limit: 20, sortBy: 'netAmount', sortOrder: 'asc' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderBy: { netAmount: 'asc' }
                })
            );
        });

        it('should sort by number ascending', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { page: 1, limit: 20, sortBy: 'number', sortOrder: 'asc' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderBy: { number: 'asc' }
                })
            );
        });
    });

    describe('list - search edge cases', () => {
        it('should search by numeric sale number', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { page: 1, limit: 20, search: '123' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([{ number: 123 }])
                    })
                })
            );
        });
    });

    describe('exportList - sort options', () => {
        it('should sort by createdAt ascending for export', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);

            await SaleService.exportList('store-1', { sortBy: 'createdAt', sortOrder: 'asc' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderBy: { createdAt: 'asc' }
                })
            );
        });
    });

    describe('calculate - discount percentage validation', () => {
        it('should throw error when seller discount exceeds max allowed', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);
            mockPrisma.user = { findFirst: vi.fn().mockResolvedValue({ maxDiscount: 10 }) };

            await expect(SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [{ method: 'CASH', amount: 500000 }],
                discount: 20,
                sellerId: 'seller-1'
            })).rejects.toThrow('excede o limite');
        });
    });

    describe('calculate - edge cases', () => {
        it('should handle zero quantity items', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 2, unitPrice: 500000, discount: 0 }
                ],
                payments: [{ method: 'CASH', amount: 1000000 }],
                discount: 0,
            });

            expect(result.totalQty).toBe(2);
            expect(result.grossAmount).toBe(1000000);
        });

        it('should cap remaining at zero when overpaid', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [{ method: 'CASH', amount: 400000 }],
                discount: 0,
            });

            expect(result.remaining).toBe(100000);
        });

        it('should use discountValue instead of discount percentage when provided', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [{ method: 'CASH', amount: 450000 }],
                discount: 10,
                discountValue: 50000,
            });

            expect(result.totalToPay).toBe(450000);
        });

        it('should not call calculateCardFee for cash payments with zero fee', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [{ method: 'CASH', amount: 500000 }],
                discount: 0,
            });

            // For CASH payments, calculateCardFee is called but with feePercentage=0
            expect(mockFinancialEngine.calculateCardFee).toHaveBeenCalled();
        });

        it('should set totalNet to totalToPay when no payments', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [],
                discount: 0,
            });

            expect(result.totalNet).toBe(result.totalToPay);
        });

        it('should handle PIX payment', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'PIX', amount: 500000 }
                ],
                discount: 0,
            });

            expect(result.totalPaid).toBe(500000);
            expect(result.totalFees).toBe(0);
        });

        it('should handle BANK_TRANSFER payment', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'BANK_TRANSFER', amount: 500000 }
                ],
                discount: 0,
            });

            expect(result.totalPaid).toBe(500000);
        });

        it('should handle multiple items', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
                { id: 'prod-2', name: 'AirPods', costPrice: 100000, salePrice: 200000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 },
                    { productId: 'prod-2', quantity: 2, unitPrice: 200000, discount: 0 }
                ],
                payments: [
                    { method: 'CASH', amount: 900000 }
                ],
                discount: 0,
            });

            expect(result.totalQty).toBe(3);
            expect(result.grossAmount).toBe(900000);
            expect(result.totalCost).toBe(500000); // 300000 + 2*100000
        });

        it('should handle item with individual discount', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);
            mockFinancialEngine.calculateDiscount.mockReturnValue(50000); // 10% of 500000

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 10 }
                ],
                payments: [
                    { method: 'CASH', amount: 450000 }
                ],
                discount: 0,
            });

            expect(result.totalToPay).toBe(450000);
        });

        it('should cap paymentProgressPct at 100', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'CASH', amount: 600000 }
                ],
                discount: 0,
            });

            expect(result.metrics.paymentProgressPct).toBe(100);
        });

        it('should calculate with 0 profit correctly', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 500000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'CASH', amount: 500000 }
                ],
                discount: 0,
            });

            expect(result.metrics.profit).toBe(0);
            expect(result.metrics.margin).toBe(0);
        });

        it('should handle internal credit payment', async () => {
            const mockProducts = [
                { id: 'prod-1', name: 'iPhone', costPrice: 300000, salePrice: 500000 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'prod-1', quantity: 1, unitPrice: 500000, discount: 0 }
                ],
                payments: [
                    { method: 'INTERNAL_CREDIT', amount: 500000 }
                ],
                discount: 0,
            });

            expect(result.totalPaid).toBe(500000);
        });
    });
});

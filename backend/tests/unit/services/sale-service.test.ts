/**
 * Unit tests for SaleService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    sale: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        aggregate: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
    },
    saleSequence: {
        upsert: vi.fn(),
    },
    financialTransaction: {
        findMany: vi.fn(),
        create: vi.fn(),
    },
    deviceTradeIn: {
        findFirst: vi.fn(),
    },
    product: {
        findMany: vi.fn(),
        update: vi.fn(),
    },
    stockMovement: {
        create: vi.fn(),
    },
    cashMovement: {
        create: vi.fn(),
    },
    cashRegister: {
        findFirst: vi.fn(),
    },
    client: {
        findFirst: vi.fn(),
    },
    user: {
        findFirst: vi.fn(),
    },
    bankAccount: {
        findFirst: vi.fn(),
    },
    $transaction: vi.fn((callback) => callback(mockPrisma)),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/services/sequence.service.js', () => ({
    SequenceService: {
        getNextNumber: vi.fn().mockResolvedValue(1),
    },
}));

vi.mock('../../../src/services/financial-engine.js', () => ({
    FinancialEngine: {
        calculateDiscount: vi.fn().mockImplementation((amount, discountPercent) => {
            return Math.round(amount * (discountPercent / 100));
        }),
        calculateCardFee: vi.fn().mockImplementation((input) => ({
            grossAmount: input.amount,
            feeAmount: 0,
            netAmount: input.amount,
        })),
    },
}));

vi.mock('../../../src/services/commission-engine.js', () => ({
    CommissionEngine: {
        generate: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: {
        log: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/modules/card-machines/card-machine.service.js', () => ({
    CardMachineService: {
        getById: vi.fn().mockResolvedValue({ id: 'm-1', name: 'Machine', operator: 'OP', fixedFee: 0, debitFee: 1.5, credit1xFee: 2.5, installmentFees: {}, hasAutoAdvance: false }),
    },
}));

vi.mock('../../../src/modules/warranty_engine/engines/creation.engine.js', () => ({
    CreationEngine: {
        create: vi.fn().mockResolvedValue({}),
    },
}));

vi.mock('../../../src/events/event-bus.js', () => ({
    EventBus: {
        emit: vi.fn(),
    },
    SystemEvents: {
        SALE_CREATED: 'SALE_CREATED',
    },
}));

vi.mock('../../../src/modules/finances/period.service.js', () => ({
    PeriodService: {
        validatePeriodOpen: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/utils/ownership.utils.js', () => ({
    OwnershipHelper: {
        validate: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/modules/dashboard/dashboard.service.js', () => ({
    DashboardService: {
        invalidateCache: vi.fn(),
    },
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        info: vi.fn(),
        error: vi.fn(),
    },
}));

vi.mock('../../../src/utils/ownership.utils.js', () => ({
    OwnershipHelper: {
        validate: vi.fn().mockResolvedValue(undefined),
    },
}));

import { SaleService } from '../../../src/modules/sales/sale.service.js';

describe('SaleService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getDefaultCashAccountId', () => {
        it('should return cash account id when found', async () => {
            mockPrisma.bankAccount.findFirst.mockResolvedValue({ id: 'cash-1' });

            const result = await SaleService.getDefaultCashAccountId('store-1');

            expect(result).toBe('cash-1');
            expect(mockPrisma.bankAccount.findFirst).toHaveBeenCalledWith({
                where: { storeId: 'store-1', type: 'CASH', isActive: true },
                select: { id: true },
                orderBy: { createdAt: 'asc' },
            });
        });

        it('should return null when no cash account found', async () => {
            mockPrisma.bankAccount.findFirst.mockResolvedValue(null);

            const result = await SaleService.getDefaultCashAccountId('store-1');

            expect(result).toBeNull();
        });
    });

    describe('calculate', () => {
        it('should calculate sale with products correctly', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50, stock: 10, isOnDemand: false },
                { id: 'p-2', name: 'Product 2', salePrice: 200, costPrice: 100, stock: 5, isOnDemand: false },
            ]);

            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'p-1', quantity: 2, unitPrice: 100 },
                    { productId: 'p-2', quantity: 1, unitPrice: 200 },
                ],
                payments: [],
                discount: 0,
            });

            expect(result.grossAmount).toBe(400);
            expect(result.totalCost).toBe(200);
            expect(result.totalQty).toBe(3);
            expect(result.items).toHaveLength(2);
        });

        it('should calculate with custom product', async () => {
            const result = await SaleService.calculate('store-1', {
                items: [
                    { productId: 'custom-1', quantity: 1, unitPrice: 150, name: 'Custom Service' },
                ],
                payments: [],
                discount: 0,
            });

            expect(result.grossAmount).toBe(150);
            expect(result.totalCost).toBe(0); // Custom products have no cost
        });

        it('should calculate with discount percentage', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50, stock: 10, isOnDemand: false },
            ]);

            const result = await SaleService.calculate('store-1', {
                items: [{ productId: 'p-1', quantity: 1, unitPrice: 100 }],
                payments: [],
                discount: 10, // 10%
                discountValue: undefined,
            });

            expect(result.discountAmountCents).toBe(10);
        });

        it('should calculate with trade-in discount', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'p-1', name: 'Product 1', salePrice: 1000, costPrice: 500, stock: 10, isOnDemand: false },
            ]);

            const result = await SaleService.calculate('store-1', {
                items: [{ productId: 'p-1', quantity: 1, unitPrice: 1000 }],
                payments: [{ method: 'CASH', amount: 800 }],
                discount: 0,
                tradeIn: { value: 200 },
            });

            expect(result.totalToPay).toBe(800);
        });

        it('should throw error for invalid price', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50, stock: 10, isOnDemand: false },
            ]);

            await expect(SaleService.calculate('store-1', {
                items: [{ productId: 'p-1', quantity: 1, unitPrice: 50 }], // Wrong price
                payments: [],
                discount: 0,
            })).rejects.toThrow('Preço inválido');
        });

        it('should throw error when product not found', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);

            await expect(SaleService.calculate('store-1', {
                items: [{ productId: 'nonexistent', quantity: 1, unitPrice: 100 }],
                payments: [],
                discount: 0,
            })).rejects.toThrow('not found');
        });

        it('should calculate remaining and change correctly', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50, stock: 10, isOnDemand: false },
            ]);

            const result = await SaleService.calculate('store-1', {
                items: [{ productId: 'p-1', quantity: 1, unitPrice: 100 }],
                payments: [{ method: 'CASH', amount: 150 }],
                discount: 0,
            });

            expect(result.remaining).toBe(0);
            expect(result.change).toBe(50);
            expect(result.totalPaid).toBe(150);
        });

        it('should calculate profit and margin correctly', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 60, stock: 10, isOnDemand: false },
            ]);

            const result = await SaleService.calculate('store-1', {
                items: [{ productId: 'p-1', quantity: 1, unitPrice: 100 }],
                payments: [{ method: 'CASH', amount: 100 }],
                discount: 0,
            });

            expect(result.metrics.profit).toBe(40);
            expect(result.metrics.margin).toBe(40); // 40% margin
            expect(result.metrics.markup).toBe(67); // ~67% markup
        });

        it('should calculate payment progress percentage', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50, stock: 10, isOnDemand: false },
            ]);

            const result = await SaleService.calculate('store-1', {
                items: [{ productId: 'p-1', quantity: 1, unitPrice: 100 }],
                payments: [{ method: 'CASH', amount: 50 }],
                discount: 0,
            });

            expect(result.metrics.paymentProgressPct).toBe(50);
        });

        it('should handle credit card with machine fees', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50, stock: 10, isOnDemand: false },
            ]);

            const result = await SaleService.calculate('store-1', {
                items: [{ productId: 'p-1', quantity: 1, unitPrice: 100 }],
                payments: [{ method: 'CREDIT_CARD', amount: 100, machineId: 'm-1', installments: 1 }],
                discount: 0,
            });

            expect(result.payments).toHaveLength(1);
            expect(result.totalFees).toBeGreaterThanOrEqual(0);
        });
    });

    describe('getTodayStats', () => {
        it('should return today stats', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: 5000 },
                _count: 10
            });
            mockPrisma.sale.count.mockResolvedValue(10);

            const result = await SaleService.getTodayStats('store-1');

            expect(result.total).toBe(5000);
            expect(result.count).toBe(10);
        });

        it('should return zero when no sales', async () => {
            mockPrisma.sale.aggregate.mockResolvedValue({
                _sum: { netAmount: null },
                _count: 0
            });
            mockPrisma.sale.count.mockResolvedValue(0);

            const result = await SaleService.getTodayStats('store-1');

            expect(result.total).toBe(0);
            expect(result.count).toBe(0);
            expect(result.ticketMedio).toBe(0);
        });
    });

    describe('list', () => {
        it('should list sales with pagination', async () => {
            const mockSales = [
                { id: 'sale-1', number: 1, netAmount: 100 },
                { id: 'sale-2', number: 2, netAmount: 200 },
            ];
            mockPrisma.sale.findMany.mockResolvedValue(mockSales);
            mockPrisma.sale.count.mockResolvedValue(2);

            const result = await SaleService.list('store-1', { page: 1, limit: 20 });

            expect(result.data).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should filter by status', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { status: 'COMPLETED' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ status: 'COMPLETED' })
                })
            );
        });

        it('should search by number or client name', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { search: 'John' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { client: { name: { contains: 'John', mode: 'insensitive' } } }
                        ])
                    })
                })
            );
        });

        it('should filter by sellerId', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { sellerId: 'seller-1' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ sellerId: 'seller-1' })
                })
            );
        });

        it('should filter by type', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);

            await SaleService.list('store-1', { type: 'PDV' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ type: 'PDV' })
                })
            );
        });

        it('should filter by payment method', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.sale.count.mockResolvedValue(0);
            mockPrisma.financialTransaction.findMany.mockResolvedValue([
                { saleId: 'sale-1' }
            ]);

            await SaleService.list('store-1', { paymentMethod: 'CREDIT_CARD' });

            expect(mockPrisma.financialTransaction.findMany).toHaveBeenCalled();
        });
    });

    describe('getById', () => {
        it('should return sale when found', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 1,
                netAmount: 100,
                costAmount: 50,
                items: [],
                client: { name: 'John' },
                seller: { id: 'seller-1', name: 'Seller' },
            };
            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.financialTransaction.findMany.mockResolvedValue([]);
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(null);

            const result = await SaleService.getById('store-1', 'sale-1');

            expect(result.id).toBe('sale-1');
        });

        it('should throw NotFoundError when sale not found', async () => {
            mockPrisma.sale.findFirst.mockResolvedValue(null);

            await expect(SaleService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Venda');
        });

        it('should calculate profit and margin', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 1,
                netAmount: 100,
                costAmount: 60,
                items: [],
                client: { name: 'John' },
                seller: { id: 'seller-1', name: 'Seller' },
            };
            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.financialTransaction.findMany.mockResolvedValue([
                { feeAmount: 5 }
            ]);
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(null);

            const result = await SaleService.getById('store-1', 'sale-1');

            expect(result.profit).toBe(40);
            expect(result.marginPct).toBe(40);
            expect(result.totalFees).toBe(5);
        });
    });

    describe('create', () => {
        it('should create a sale with products', async () => {
            const mockClient = { id: 'client-1', name: 'John' };
            const mockSeller = { id: 'seller-1', name: 'Seller' };
            const mockProducts = [
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50, stock: 10, isOnDemand: false }
            ];
            const mockCreatedSale = {
                id: 'sale-1',
                number: 1,
                netAmount: 100,
                costAmount: 50,
                status: 'COMPLETED',
                client: { name: 'John' },
                seller: { id: 'seller-1', name: 'Seller' },
                items: [],
            };

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.user.findFirst.mockResolvedValue(mockSeller);
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);
            mockPrisma.cashRegister.findFirst.mockResolvedValue({ id: 'reg-1', status: 'OPEN' });
            mockPrisma.bankAccount.findFirst.mockResolvedValue({ id: 'cash-1' });

            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    saleSequence: { upsert: vi.fn().mockResolvedValue({ lastNumber: 1 }) },
                    sale: { create: vi.fn().mockResolvedValue(mockCreatedSale) },
                    product: {
                        findMany: vi.fn().mockResolvedValue(mockProducts),
                        update: vi.fn().mockResolvedValue({}),
                    },
                    stockMovement: { create: vi.fn().mockResolvedValue({}) },
                    cashMovement: { create: vi.fn().mockResolvedValue({}) },
                    financialTransaction: { create: vi.fn().mockResolvedValue({}) },
                };
                return callback(tx);
            });

            const result = await SaleService.create('store-1', {
                clientId: 'client-1',
                sellerId: 'seller-1',
                items: [{ productId: 'p-1', quantity: 1, unitPrice: 100 }],
                payments: [{ method: 'CASH', amount: 100 }],
                discount: 0,
            });

            expect(result.id).toBe('sale-1');
            expect(result.status).toBe('COMPLETED');
        });

        it('should return existing sale for duplicate idempotency key', async () => {
            const existingSale = {
                id: 'sale-1',
                number: 1,
                status: 'COMPLETED',
                idempotencyKey: 'unique-key'
            };

            mockPrisma.sale.findFirst.mockResolvedValue(existingSale);

            const result = await SaleService.create('store-1', {
                clientId: 'client-1',
                sellerId: 'seller-1',
                idempotencyKey: 'unique-key',
                items: [{ productId: 'p-1', quantity: 1, unitPrice: 100 }],
                payments: [{ method: 'CASH', amount: 100 }],
                discount: 0,
            });

            expect(result.id).toBe('sale-1');
        });

        it('should throw error when client not found', async () => {
            // OwnershipHelper.validate is what checks the client
            const { OwnershipHelper } = await import('../../../src/utils/ownership.utils.js');
            OwnershipHelper.validate.mockRejectedValue(new Error('Client'));

            await expect(SaleService.create('store-1', {
                clientId: 'nonexistent',
                sellerId: 'seller-1',
                items: [],
                payments: [],
                discount: 0,
            })).rejects.toThrow('Client');
        });

        it('should throw error when no cash register open', async () => {
            const { OwnershipHelper } = await import('../../../src/utils/ownership.utils.js');
            OwnershipHelper.validate.mockResolvedValue(undefined);

            const mockClient = { id: 'client-1', name: 'John' };
            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.user.findFirst.mockResolvedValue({ id: 'seller-1', name: 'Seller' });
            mockPrisma.product.findMany.mockResolvedValue([]);
            mockPrisma.cashRegister.findFirst.mockResolvedValue(null);

            await expect(SaleService.create('store-1', {
                clientId: 'client-1',
                sellerId: 'seller-1',
                items: [{ productId: 'custom-1', quantity: 1, unitPrice: 100, name: 'Custom' }],
                payments: [{ method: 'CASH', amount: 100 }],
                discount: 0,
            })).rejects.toThrow('caixa aberto');
        });

        it('should throw error when payment is insufficient', async () => {
            const { OwnershipHelper } = await import('../../../src/utils/ownership.utils.js');
            OwnershipHelper.validate.mockResolvedValue(undefined);

            const mockClient = { id: 'client-1', name: 'John' };
            const mockProducts = [
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50, stock: 10, isOnDemand: false }
            ];

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.user.findFirst.mockResolvedValue({ id: 'seller-1', name: 'Seller' });
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);
            mockPrisma.cashRegister.findFirst.mockResolvedValue({ id: 'reg-1', status: 'OPEN' });

            await expect(SaleService.create('store-1', {
                clientId: 'client-1',
                sellerId: 'seller-1',
                items: [{ productId: 'p-1', quantity: 1, unitPrice: 100 }],
                payments: [{ method: 'CASH', amount: 50 }], // Only 50, need 100
                discount: 0,
            })).rejects.toThrow('Pagamento insuficiente');
        });
    });

    describe('exportList', () => {
        it('should export sales with all filters', async () => {
            const mockSales = [
                { id: 'sale-1', number: 1, netAmount: 50000, status: 'COMPLETED', client: { id: 'c-1', name: 'João', cpfCnpj: '123' } },
                { id: 'sale-2', number: 2, netAmount: 30000, status: 'PENDING', client: { id: 'c-2', name: 'Maria', cpfCnpj: '456' } },
            ];
            mockPrisma.sale.findMany.mockResolvedValue(mockSales);

            const result = await SaleService.exportList('store-1', {
                startDate: '2026-01-01',
                endDate: '2026-03-31',
                status: 'COMPLETED',
                sellerId: 'seller-1',
                type: 'RETAIL',
                search: 'João',
                sortBy: 'createdAt',
                sortOrder: 'desc',
                paymentMethod: 'CASH',
                limit: 50,
                minAmount: 10000,
                maxAmount: 100000
            });

            expect(result).toHaveLength(2);
            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith({
                where: expect.objectContaining({
                    storeId: 'store-1',
                    status: 'COMPLETED',
                    sellerId: 'seller-1',
                    type: 'RETAIL',
                    createdAt: expect.any(Object)
                }),
                take: 50,
                orderBy: { createdAt: 'desc' },
                include: { client: { select: { id: true, name: true, cpfCnpj: true } } }
            });
        });

        it('should export sales by ids list', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([{ id: 'sale-1', number: 1 }]);

            await SaleService.exportList('store-1', { ids: 'sale-1,sale-2' });

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        id: { in: ['sale-1', 'sale-2'] }
                    })
                })
            );
        });

        it('should use default limit and sort', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);

            await SaleService.exportList('store-1', {});

            expect(mockPrisma.sale.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    take: 200,
                    orderBy: { createdAt: 'desc' }
                })
            );
        });
    });
});

/**
 * Unit tests for QuotesService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    quote: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        updateMany: vi.fn(),
    },
    quoteSequence: {
        upsert: vi.fn(),
    },
    quoteScenario: {
        findFirst: vi.fn(),
    },
    user: {
        findMany: vi.fn(),
    },
    product: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
    },
    $transaction: vi.fn((callback) => callback(mockPrisma)),
    $queryRaw: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/modules/quotes_engine/utils/product-loader.js', () => ({
    ProductLoader: {
        loadAsMap: vi.fn().mockResolvedValue({}),
    },
}));

vi.mock('../../../src/modules/quotes_engine/engines/pricing.engine.js', () => ({
    PricingEngine: {
        calculateAll: vi.fn().mockReturnValue([]),
    },
}));

vi.mock('../../../src/modules/quotes_engine/engines/validation.engine.js', () => ({
    ValidationEngine: {
        validate: vi.fn().mockReturnValue({ valid: true, errors: [] }),
        checkConversionLock: vi.fn(),
    },
}));

vi.mock('../../../src/modules/quotes_engine/engines/conversion.engine.js', () => ({
    ConversionEngine: {
        toServiceOrder: vi.fn().mockResolvedValue({ id: 'so-1' }),
        convertToOrder: vi.fn().mockResolvedValue({ id: 'so-1' }),
    },
}));

vi.mock('../../../src/modules/quotes_engine/engines/metrics.engine.js', () => ({
    MetricsEngine: {
        recordQuoteCreated: vi.fn(),
        getDashboardStats: vi.fn().mockResolvedValue({ total: 0, approved: 0, pending: 0 }),
        getPipelineData: vi.fn().mockResolvedValue({ pipeline: [] }),
    },
}));

vi.mock('../../../src/modules/quotes_engine/engines/scenarios.engine.js', () => ({
    ScenariosEngine: {
        syncScenarios: vi.fn().mockResolvedValue(undefined),
    },
}));

import { QuotesService } from '../../../src/modules/quotes_engine/services/quotes.service.js';

describe('QuotesService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('list', () => {
        it('should return paginated quotes', async () => {
            const mockQuotes = [
                { id: 'q-1', number: 1, client: { name: 'John' }, scenarios: [] },
                { id: 'q-2', number: 2, client: { name: 'Jane' }, scenarios: [] },
            ];
            mockPrisma.quote.findMany.mockResolvedValue(mockQuotes);
            mockPrisma.quote.count.mockResolvedValue(2);

            const result = await QuotesService.list('store-1', { page: 1, limit: 10 });

            expect(result.data).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
            expect(result.pagination.page).toBe(1);
            expect(result.pagination.limit).toBe(10);
        });

        it('should filter by status', async () => {
            mockPrisma.quote.findMany.mockResolvedValue([]);
            mockPrisma.quote.count.mockResolvedValue(0);

            await QuotesService.list('store-1', { status: 'APPROVED' });

            expect(mockPrisma.quote.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ status: 'APPROVED' })
                })
            );
        });

        it('should filter by clientId', async () => {
            mockPrisma.quote.findMany.mockResolvedValue([]);
            mockPrisma.quote.count.mockResolvedValue(0);

            await QuotesService.list('store-1', { clientId: 'client-1' });

            expect(mockPrisma.quote.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ clientId: 'client-1' })
                })
            );
        });

        it('should filter by sellerId', async () => {
            mockPrisma.quote.findMany.mockResolvedValue([]);
            mockPrisma.quote.count.mockResolvedValue(0);

            await QuotesService.list('store-1', { sellerId: 'seller-1' });

            expect(mockPrisma.quote.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ sellerId: 'seller-1' })
                })
            );
        });

        it('should filter by date range', async () => {
            mockPrisma.quote.findMany.mockResolvedValue([]);
            mockPrisma.quote.count.mockResolvedValue(0);

            await QuotesService.list('store-1', {
                startDate: '2026-01-01',
                endDate: '2026-01-31'
            });

            expect(mockPrisma.quote.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        createdAt: expect.objectContaining({
                            gte: expect.any(Date),
                            lte: expect.any(Date)
                        })
                    })
                })
            );
        });

        it('should include client and seller data', async () => {
            mockPrisma.quote.findMany.mockResolvedValue([]);
            mockPrisma.quote.count.mockResolvedValue(0);

            await QuotesService.list('store-1', {});

            expect(mockPrisma.quote.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    include: expect.objectContaining({
                        client: { select: { name: true, phone: true } },
                        seller: { select: { name: true } }
                    })
                })
            );
        });

        it('should order by createdAt desc', async () => {
            mockPrisma.quote.findMany.mockResolvedValue([]);
            mockPrisma.quote.count.mockResolvedValue(0);

            await QuotesService.list('store-1', {});

            expect(mockPrisma.quote.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderBy: { createdAt: 'desc' }
                })
            );
        });
    });

    describe('getById', () => {
        it('should return quote with full data', async () => {
            const mockQuote = {
                id: 'q-1',
                client: { name: 'John' },
                seller: { id: 'seller-1', name: 'Seller' },
                scenarios: [{ items: [] }]
            };
            mockPrisma.quote.findUnique.mockResolvedValue(mockQuote);

            const result = await QuotesService.getById('store-1', 'q-1');

            expect(result).toEqual(mockQuote);
            expect(mockPrisma.quote.findUnique).toHaveBeenCalledWith({
                where: { id: 'q-1', storeId: 'store-1' },
                include: {
                    client: true,
                    seller: { select: { id: true, name: true } },
                    scenarios: { include: { items: true } }
                }
            });
        });

        it('should throw error when quote not found', async () => {
            mockPrisma.quote.findUnique.mockResolvedValue(null);

            await expect(QuotesService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Orçamento não encontrado');
        });
    });

    describe('calculateEngine', () => {
        it('should return calculated scenarios', async () => {
            const { PricingEngine } = await import('../../../src/modules/quotes_engine/engines/pricing.engine.js');
            const mockScenarios = [{ items: [{ productId: 'p-1', price: 1000 }] }];
            PricingEngine.calculateAll.mockReturnValue([{ total: 1000 }]);

            const result = await QuotesService.calculateEngine('store-1', { scenarios: mockScenarios });

            expect(result).toEqual([{ total: 1000 }]);
        });
    });

    describe('convertToOrder', () => {
        it('should call ConversionEngine.convertToOrder', async () => {
            const { ConversionEngine } = await import('../../../src/modules/quotes_engine/engines/conversion.engine.js');
            ConversionEngine.convertToOrder.mockResolvedValue({ id: 'so-1' });

            const result = await QuotesService.convertToOrder('store-1', 'q-1', 'user-1', 'scenario-1');

            expect(ConversionEngine.convertToOrder).toHaveBeenCalled();
        });
    });

    describe('getDashboardStats', () => {
        it('should call MetricsEngine.getDashboardStats', async () => {
            const { MetricsEngine } = await import('../../../src/modules/quotes_engine/engines/metrics.engine.js');
            MetricsEngine.getDashboardStats.mockResolvedValue({
                total: 10,
                approved: 5,
                pending: 3
            });

            const result = await QuotesService.getDashboardStats('store-1');

            expect(result.total).toBe(10);
            expect(MetricsEngine.getDashboardStats).toHaveBeenCalled();
        });
    });

    describe('getPipelineData', () => {
        it('should call MetricsEngine.getPipelineData', async () => {
            const { MetricsEngine } = await import('../../../src/modules/quotes_engine/engines/metrics.engine.js');
            MetricsEngine.getPipelineData.mockResolvedValue({
                pipeline: [{ stage: 'DRAFT', count: 5 }]
            });

            const result = await QuotesService.getPipelineData('store-1');

            expect(result.pipeline).toHaveLength(1);
            expect(MetricsEngine.getPipelineData).toHaveBeenCalled();
        });
    });

    describe('create', () => {
        it('should create a quote with calculated scenarios', async () => {
            const mockQuote = {
                id: 'q-1',
                number: 1,
                status: 'DRAFT',
                clientId: 'client-1'
            };
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    quoteSequence: {
                        upsert: vi.fn().mockResolvedValue({ storeId: 'store-1', lastNumber: 1 })
                    },
                    quote: {
                        create: vi.fn().mockResolvedValue(mockQuote)
                    }
                };
                return callback(tx);
            });

            const result = await QuotesService.create('store-1', 'seller-1', {
                clientId: 'client-1',
                scenarios: [{
                    items: [{ productId: 'p-1', quantity: 1, price: 1000 }]
                }]
            });

            expect(result.id).toBe('q-1');
        });
    });

    describe('update', () => {
        it('should update quote and sync scenarios', async () => {
            const mockQuote = {
                id: 'q-1',
                status: 'DRAFT',
                scenarios: []
            };
            const updatedQuote = {
                id: 'q-1',
                status: 'DRAFT',
                deviceBrand: 'Apple',
                scenarios: []
            };

            mockPrisma.quote.findUnique.mockResolvedValue(mockQuote);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    quote: {
                        update: vi.fn().mockResolvedValue(updatedQuote)
                    }
                };
                return callback(tx);
            });

            const result = await QuotesService.update('store-1', 'q-1', {
                deviceBrand: 'Apple',
                scenarios: [{ items: [] }]
            });

            expect(result.deviceBrand).toBe('Apple');
        });

        it('should throw error when quote not found', async () => {
            mockPrisma.quote.findUnique.mockResolvedValue(null);

            await expect(QuotesService.update('store-1', 'nonexistent', {
                scenarios: [{ items: [] }]
            })).rejects.toThrow('Orçamento não encontrado');
        });
    });

    describe('updateStatus', () => {
        it('should update quote status', async () => {
            const updatedQuote = { id: 'q-1', status: 'APPROVED' };
            mockPrisma.quote.update.mockResolvedValue(updatedQuote);

            const result = await QuotesService.updateStatus('store-1', 'q-1', 'APPROVED');

            expect(result.status).toBe('APPROVED');
            expect(mockPrisma.quote.update).toHaveBeenCalledWith({
                where: { id: 'q-1', storeId: 'store-1' },
                data: { status: 'APPROVED', lostReason: undefined, updatedAt: expect.any(Date) }
            });
        });

        it('should update status with lost reason', async () => {
            const updatedQuote = { id: 'q-1', status: 'REJECTED', lostReason: 'Too expensive' };
            mockPrisma.quote.update.mockResolvedValue(updatedQuote);

            const result = await QuotesService.updateStatus('store-1', 'q-1', 'REJECTED', 'Too expensive');

            expect(result.lostReason).toBe('Too expensive');
        });
    });

    describe('delete', () => {
        it('should delete a draft quote', async () => {
            const mockQuote = { id: 'q-1', status: 'DRAFT' };
            mockPrisma.quote.findUnique.mockResolvedValue(mockQuote);
            mockPrisma.quote.delete.mockResolvedValue(mockQuote);

            const result = await QuotesService.delete('store-1', 'q-1');

            expect(mockPrisma.quote.delete).toHaveBeenCalledWith({
                where: { id: 'q-1', storeId: 'store-1' }
            });
        });

        it('should throw error when trying to delete converted quote', async () => {
            const mockQuote = { id: 'q-1', status: 'CONVERTED' };
            mockPrisma.quote.findUnique.mockResolvedValue(mockQuote);

            await expect(QuotesService.delete('store-1', 'q-1'))
                .rejects.toThrow('Não é possível excluir um orçamento já convertido em OS');
        });

        it('should throw error when quote not found', async () => {
            mockPrisma.quote.findUnique.mockResolvedValue(null);

            await expect(QuotesService.delete('store-1', 'nonexistent'))
                .rejects.toThrow('Orçamento não encontrado');
        });
    });

    describe('getPublicQuote', () => {
        it('should return sanitized public quote data', async () => {
            const mockQuote = {
                id: 'q-1',
                number: 1,
                status: 'SENT',
                deviceBrand: 'Apple',
                deviceModel: 'iPhone 14',
                issue: 'Screen broken',
                validUntil: new Date(Date.now() + 86400000),
                createdAt: new Date(),
                client: { name: 'John', phone: '123456' },
                scenarios: [{
                    id: 's-1',
                    name: 'Scenario 1',
                    isRecommended: true,
                    grossAmount: 1000,
                    discount: 0,
                    netAmount: 1000,
                    items: [{
                        id: 'i-1',
                        type: 'PRODUCT',
                        description: 'Screen',
                        quantity: 1,
                        price: 1000,
                        costPrice: 500,
                        margin: 50
                    }]
                }]
            };

            mockPrisma.$queryRaw.mockResolvedValue([{ storeId: 'store-1' }]);
            mockPrisma.quote.findUnique.mockResolvedValue(mockQuote);

            const result = await QuotesService.getPublicQuote('q-1');

            expect(result.id).toBe('q-1');
            expect(result.status).toBe('SENT');
            expect(result.client.name).toBe('John');
            expect(result.scenarios[0].items[0].costPrice).toBeUndefined();
        });

        it('should throw error for expired quote', async () => {
            const mockQuote = {
                id: 'q-1',
                status: 'SENT',
                validUntil: new Date(Date.now() - 86400000),
                client: { name: 'John', phone: '123' },
                scenarios: []
            };

            mockPrisma.$queryRaw.mockResolvedValue([{ storeId: 'store-1' }]);
            mockPrisma.quote.findUnique.mockResolvedValue(mockQuote);

            await expect(QuotesService.getPublicQuote('q-1'))
                .rejects.toThrow('Este orçamento expirou');
        });

        it('should throw error for forbidden status', async () => {
            const mockQuote = {
                id: 'q-1',
                status: 'DRAFT',
                validUntil: null,
                client: { name: 'John', phone: '123' },
                scenarios: []
            };

            mockPrisma.$queryRaw.mockResolvedValue([{ storeId: 'store-1' }]);
            mockPrisma.quote.findUnique.mockResolvedValue(mockQuote);

            await expect(QuotesService.getPublicQuote('q-1'))
                .rejects.toThrow('não está disponível para visualização');
        });

        it('should throw error when quote not found via raw query', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([]);

            await expect(QuotesService.getPublicQuote('nonexistent'))
                .rejects.toThrow('Orçamento não encontrado');
        });
    });

    describe('approvePublicQuote', () => {
        it('should approve a sent quote', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([{ storeId: 'store-1', status: 'SENT', validUntil: null }]);
            mockPrisma.quote.update.mockResolvedValue({ id: 'q-1', status: 'APPROVED' });

            const result = await QuotesService.approvePublicQuote('q-1', 's-1');

            expect(result.status).toBe('APPROVED');
        });

        it('should return alreadyDone for already approved quote', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([{ storeId: 'store-1', status: 'APPROVED', validUntil: null }]);

            const result = await QuotesService.approvePublicQuote('q-1', 's-1');

            expect(result).toEqual({ success: true, alreadyDone: true });
        });

        it('should throw error for expired quote', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([{
                storeId: 'store-1',
                status: 'SENT',
                validUntil: new Date(Date.now() - 86400000)
            }]);

            await expect(QuotesService.approvePublicQuote('q-1', 's-1'))
                .rejects.toThrow('Este orçamento expirou e não pode ser aprovado');
        });

        it('should throw error for invalid status', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([{ storeId: 'store-1', status: 'DRAFT', validUntil: null }]);

            await expect(QuotesService.approvePublicQuote('q-1', 's-1'))
                .rejects.toThrow('não pode mais ser aprovado');
        });

        it('should throw error when quote not found', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([]);

            await expect(QuotesService.approvePublicQuote('nonexistent', 's-1'))
                .rejects.toThrow('Orçamento não encontrado');
        });
    });

    describe('rejectPublicQuote', () => {
        it('should reject a sent quote with reason', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([{ storeId: 'store-1', status: 'SENT' }]);
            mockPrisma.quote.update.mockResolvedValue({ id: 'q-1', status: 'REJECTED', lostReason: 'Too expensive' });

            const result = await QuotesService.rejectPublicQuote('q-1', 'Too expensive');

            expect(result.status).toBe('REJECTED');
            expect(mockPrisma.quote.update).toHaveBeenCalledWith({
                where: { id: 'q-1', storeId: 'store-1' },
                data: { status: 'REJECTED', lostReason: 'Too expensive', updatedAt: expect.any(Date) }
            });
        });

        it('should use default reason when none provided', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([{ storeId: 'store-1', status: 'SENT' }]);
            mockPrisma.quote.update.mockResolvedValue({ id: 'q-1', status: 'REJECTED' });

            await QuotesService.rejectPublicQuote('q-1', '');

            expect(mockPrisma.quote.update).toHaveBeenCalledWith({
                where: { id: 'q-1', storeId: 'store-1' },
                data: { status: 'REJECTED', lostReason: 'Recusado pelo cliente', updatedAt: expect.any(Date) }
            });
        });

        it('should return alreadyDone for already rejected quote', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([{ storeId: 'store-1', status: 'REJECTED' }]);

            const result = await QuotesService.rejectPublicQuote('q-1', 'reason');

            expect(result).toEqual({ success: true, alreadyDone: true });
        });

        it('should throw error for invalid status', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([{ storeId: 'store-1', status: 'DRAFT' }]);

            await expect(QuotesService.rejectPublicQuote('q-1', 'reason'))
                .rejects.toThrow('não pode ser rejeitado');
        });

        it('should throw error when quote not found', async () => {
            mockPrisma.$queryRaw.mockResolvedValue([]);

            await expect(QuotesService.rejectPublicQuote('nonexistent', 'reason'))
                .rejects.toThrow('Orçamento não encontrado');
        });
    });

    describe('expireQuotes', () => {
        it('should return zero when no expired quotes', async () => {
            mockPrisma.quote.findMany.mockResolvedValue([]);

            const result = await QuotesService.expireQuotes('store-1');

            expect(result.expiredCount).toBe(0);
        });

        it('should expire sent quotes past validity', async () => {
            const expiredQuotes = [{ id: 'q-1' }, { id: 'q-2' }];
            mockPrisma.quote.findMany.mockResolvedValue(expiredQuotes);
            mockPrisma.quote.updateMany.mockResolvedValue({ count: 2 });

            const result = await QuotesService.expireQuotes('store-1');

            expect(result.expiredCount).toBe(2);
            expect(mockPrisma.quote.updateMany).toHaveBeenCalledWith({
                where: {
                    storeId: 'store-1',
                    status: 'SENT',
                    validUntil: { lt: expect.any(Date) }
                },
                data: { status: 'EXPIRED', lastContactAt: expect.any(Date) }
            });
        });
    });

    describe('getApprovedWithoutOs', () => {
        it('should return approved quotes without OS', async () => {
            const mockQuotes = [{
                id: 'q-1',
                number: 1,
                updatedAt: new Date(),
                client: { id: 'c-1', name: 'John', phone: '123' },
                seller: { id: 's-1', name: 'Seller' },
                scenarios: [{ netAmount: 1000 }]
            }];
            mockPrisma.quote.findMany.mockResolvedValue(mockQuotes);

            const result = await QuotesService.getApprovedWithoutOs('store-1');

            expect(result.count).toBe(1);
            expect(result.totalValue).toBe(1000);
            expect(result.quotes[0].clientName).toBe('John');
        });

        it('should return zero when no approved quotes', async () => {
            mockPrisma.quote.findMany.mockResolvedValue([]);

            const result = await QuotesService.getApprovedWithoutOs('store-1');

            expect(result.count).toBe(0);
            expect(result.totalValue).toBe(0);
        });
    });

    describe('validateConversion', () => {
        it('should return canConvert false when quote not found', async () => {
            mockPrisma.quote.findFirst.mockResolvedValue(null);

            const result = await QuotesService.validateConversion('store-1', 'nonexistent');

            expect(result.canConvert).toBe(false);
            expect(result.blockingErrors).toContain('Orçamento não encontrado');
        });

        it('should return blocking errors for missing client', async () => {
            mockPrisma.quote.findFirst.mockResolvedValue({
                id: 'q-1',
                clientId: null,
                status: 'APPROVED',
                scenarios: [],
                convertedToOs: []
            });

            const result = await QuotesService.validateConversion('store-1', 'q-1');

            expect(result.canConvert).toBe(false);
            expect(result.blockingErrors).toContain('Cliente é obrigatório para conversão');
        });

        it('should return blocking errors when already converted', async () => {
            mockPrisma.quote.findFirst.mockResolvedValue({
                id: 'q-1',
                clientId: 'c-1',
                status: 'CONVERTED',
                scenarios: [],
                convertedToOs: [{ id: 'so-1' }]
            });

            const result = await QuotesService.validateConversion('store-1', 'q-1');

            expect(result.canConvert).toBe(false);
            expect(result.blockingErrors).toContain('Orçamento já foi convertido em OS');
        });

        it('should return canConvert true with warnings for stock issues', async () => {
            mockPrisma.quote.findFirst.mockResolvedValue({
                id: 'q-1',
                clientId: 'c-1',
                status: 'APPROVED',
                scenarios: [{
                    id: 's-1',
                    items: [{ productId: 'p-1', price: 100 }]
                }],
                convertedToOs: []
            });
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'p-1', name: 'Product', quantity: 0 }
            ]);

            const result = await QuotesService.validateConversion('store-1', 'q-1');

            expect(result.canConvert).toBe(true);
            expect(result.warnings.length).toBeGreaterThan(0);
        });
    });

    describe('checkPriceDrift', () => {
        it('should return no drift when scenario not found', async () => {
            mockPrisma.quoteScenario.findFirst.mockResolvedValue(null);

            const result = await QuotesService.checkPriceDrift('store-1', 'q-1', 'nonexistent');

            expect(result.hasDrift).toBe(false);
        });

        it('should detect price drift over threshold', async () => {
            mockPrisma.quoteScenario.findFirst.mockResolvedValue({
                id: 's-1',
                items: [{ productId: 'p-1', price: 100, description: 'Product' }]
            });
            mockPrisma.product.findFirst.mockResolvedValue({
                id: 'p-1',
                storeId: 'store-1',
                price: 120,
                name: 'Product'
            });

            const result = await QuotesService.checkPriceDrift('store-1', 'q-1', 's-1');

            expect(result.hasDrift).toBe(true);
            expect(result.items.length).toBe(1);
        });
    });

    describe('listSellers', () => {
        it('should return sellers list', async () => {
            const mockSellers = [
                { id: 'u-1', name: 'Seller 1' },
                { id: 'u-2', name: 'Seller 2' }
            ];
            mockPrisma.user.findMany.mockResolvedValue(mockSellers);

            const result = await QuotesService.listSellers('store-1');

            expect(result).toHaveLength(2);
            expect(mockPrisma.user.findMany).toHaveBeenCalledWith({
                where: { storeId: 'store-1', role: { in: ['OWNER', 'MANAGER', 'SELLER', 'TECHNICIAN', 'TECHNICIAN_SELLER'] } },
                select: { id: true, name: true },
                take: 100
            });
        });
    });

    describe('getAdvancedMetrics', () => {
        it('should call MetricsEngine with correct date range', async () => {
            const { MetricsEngine } = await import('../../../src/modules/quotes_engine/engines/metrics.engine.js');
            MetricsEngine.getDashboardStats.mockResolvedValue({ total: 10 });

            const result = await QuotesService.getAdvancedMetrics('store-1', 'month');

            expect(MetricsEngine.getDashboardStats).toHaveBeenCalled();
            expect(result.total).toBe(10);
        });
    });
});

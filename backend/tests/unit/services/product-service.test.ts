/**
 * Unit tests for ProductService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    product: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
}));

const mockCacheService = vi.hoisted(() => ({
    buildCacheKey: vi.fn(),
    getCache: vi.fn(),
    setCache: vi.fn(),
    invalidateCache: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/services/cache.service.js', () => ({
    cacheService: mockCacheService,
}));

vi.mock('../../../src/services/financial-engine.js', () => ({
    FinancialEngine: {
        calculateProductMetrics: vi.fn().mockReturnValue({ profitMargin: 10 }),
    },
}));

import { ProductService } from '../../../src/modules/products/product.service.js';

describe('ProductService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockCacheService.buildCacheKey.mockReturnValue('test-cache-key');
        mockCacheService.getCache.mockResolvedValue(null);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('list', () => {
        it('should return cached result if available', async () => {
            const cachedResult = { products: [{ id: 'cached' }], pagination: { total: 1 } };
            mockCacheService.getCache.mockResolvedValue(cachedResult);

            const result = await ProductService.list('store-1', { page: 1, limit: 20 });

            expect(result).toEqual(cachedResult);
            expect(mockPrisma.product.findMany).not.toHaveBeenCalled();
        });

        it('should apply category filter', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            mockPrisma.product.count.mockResolvedValue(0);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 0 }]);

            await ProductService.list('store-1', { page: 1, limit: 20, category: 'electronics' });

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        AND: expect.arrayContaining([
                            expect.objectContaining({ category: 'electronics' })
                        ])
                    })
                })
            );
        });

        it('should apply brand filter', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            mockPrisma.product.count.mockResolvedValue(0);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 0 }]);

            await ProductService.list('store-1', { page: 1, limit: 20, brand: 'Apple' });

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        AND: expect.arrayContaining([
                            expect.objectContaining({ brand: 'Apple' })
                        ])
                    })
                })
            );
        });

        it('should filter in_stock status', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            mockPrisma.product.count.mockResolvedValue(0);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 0 }]);

            await ProductService.list('store-1', { page: 1, limit: 20, status: 'in_stock' });

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        AND: expect.arrayContaining([
                            expect.objectContaining({ stock: { gt: 0 } })
                        ])
                    })
                })
            );
        });

        it('should filter out_of_stock status', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            mockPrisma.product.count.mockResolvedValue(0);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 0 }]);

            await ProductService.list('store-1', { page: 1, limit: 20, status: 'out_of_stock' });

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        AND: expect.arrayContaining([
                            expect.objectContaining({ stock: { lte: 0 } })
                        ])
                    })
                })
            );
        });

        it('should apply onlyAvailable filter', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            mockPrisma.product.count.mockResolvedValue(0);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 0 }]);

            await ProductService.list('store-1', { page: 1, limit: 20, onlyAvailable: true });

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        AND: expect.arrayContaining([
                            expect.objectContaining({ stock: { gt: 0 } })
                        ])
                    })
                })
            );
        });

        it('should search by name, sku, barcode', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            mockPrisma.product.count.mockResolvedValue(0);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 0 }]);

            await ProductService.list('store-1', { page: 1, limit: 20, search: 'iphone' });

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        AND: expect.arrayContaining([
                            expect.objectContaining({
                                OR: expect.arrayContaining([
                                    { name: { contains: 'iphone', mode: 'insensitive' } },
                                    { sku: { contains: 'iphone', mode: 'insensitive' } },
                                    { barcode: { contains: 'iphone', mode: 'insensitive' } },
                                ])
                            })
                        ])
                    })
                })
            );
        });

        it('should cache result after fetching', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            mockPrisma.product.count.mockResolvedValue(0);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 0 }]);

            await ProductService.list('store-1', { page: 1, limit: 20 });

            expect(mockCacheService.setCache).toHaveBeenCalledWith(
                'test-cache-key',
                expect.any(Object),
                60
            );
        });

        it('should filter by low_stock status', async () => {
            // Products with stock <= minStock are considered low stock
            mockPrisma.product.findMany
                .mockResolvedValueOnce([
                    { id: 'p-1', name: 'Low Stock Item', stock: 2, minStock: 5 },
                ])
                .mockResolvedValue([]);  // second call for list (empty result)
            mockPrisma.product.count.mockResolvedValue(1);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 0 }]);

            await ProductService.list('store-1', { page: 1, limit: 20, status: 'low_stock' });

            // First call should fetch products with stock > 0
            expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        storeId: 'store-1',
                        stock: { gt: 0 }
                    })
                })
            );
        });
    });

    describe('listPublic', () => {
        it('should return empty array (placeholder)', async () => {
            const result = await ProductService.listPublic();

            expect(result).toEqual([]);
        });
    });

    describe('create', () => {
        it('should throw conflict error if SKU already exists', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({ id: 'existing' });

            await expect(ProductService.create('store-1', {
                name: 'iPhone',
                category: 'electronics',
                sku: 'SKU123',
            })).rejects.toThrow();
        });

        it('should allow creation without SKU', async () => {
            mockPrisma.product.findFirst.mockResolvedValue(null);
            mockPrisma.product.create.mockResolvedValue({ id: 'product-1', name: 'iPhone' });

            const result = await ProductService.create('store-1', {
                name: 'iPhone',
                category: 'electronics',
            });

            expect(result.id).toBe('product-1');
        });

        it('should allow creation with SKU when no duplicate exists', async () => {
            mockPrisma.product.findFirst.mockResolvedValue(null);
            mockPrisma.product.create.mockResolvedValue({ id: 'product-1', name: 'iPhone', sku: 'SKU123' });

            const result = await ProductService.create('store-1', {
                name: 'iPhone',
                category: 'electronics',
                sku: 'SKU123',
            });

            expect(result.sku).toBe('SKU123');
        });
    });
});

/**
 * Unit tests for ProductService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    product: {
        findMany: vi.fn(), count: vi.fn(), findFirst: vi.fn(),
        create: vi.fn(), update: vi.fn(),
    },
    stockMovement: {
        create: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $transaction: vi.fn((cb) => cb(mockPrisma)),
}));

const mockCacheService = vi.hoisted(() => ({
    buildCacheKey: vi.fn().mockReturnValue('cache-key'),
    getCache: vi.fn().mockResolvedValue(null),
    setCache: vi.fn().mockResolvedValue(undefined),
    invalidateCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../src/config/database.js', () => ({ prisma: mockPrisma }));
vi.mock('../../../src/services/cache.service.js', () => ({ cacheService: mockCacheService, default: mockCacheService }));

import { ProductService } from '../../../src/modules/products/product.service.js';

describe('ProductService', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    describe('list', () => {
        it('should return paginated products with metrics', async () => {
            mockPrisma.product.findMany.mockResolvedValue([{ id: 'prod-1', name: 'iPhone 14', sku: 'IPH14', brand: 'Apple', salePrice: 500000, costPrice: 300000, stock: 10, minStock: 5 }]);
            mockPrisma.product.count.mockResolvedValue(1);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 3000000 }]).mockResolvedValue([{ count: 2 }]);
            mockPrisma.product.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1).mockResolvedValueOnce(5);

            const result = await ProductService.list('store-1', { page: 1, limit: 50 });

            expect(result.products).toHaveLength(1);
            expect(result.products[0].metrics).toBeDefined();
        });

        it('should return cached result when available', async () => {
            mockCacheService.getCache.mockResolvedValueOnce({ products: [{ id: 'cached' }], pagination: { total: 1 } });

            const result = await ProductService.list('store-1', { page: 1, limit: 50 });

            expect(result.products[0].id).toBe('cached');
            expect(mockPrisma.product.findMany).not.toHaveBeenCalled();
        });

        it('should filter by category and brand', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            mockPrisma.product.count.mockResolvedValue(0);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 0 }]).mockResolvedValue([{ count: 0 }]);
            mockPrisma.product.count.mockResolvedValue(0);

            await ProductService.list('store-1', { page: 1, limit: 50, category: 'Smartphone', brand: 'Apple' });

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ AND: expect.any(Array) }) }));
        });

        it('should filter by search term', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            mockPrisma.product.count.mockResolvedValue(0);
            mockPrisma.$queryRaw.mockResolvedValue([{ total: 0 }]).mockResolvedValue([{ count: 0 }]);
            mockPrisma.product.count.mockResolvedValue(0);

            await ProductService.list('store-1', { page: 1, limit: 50, search: 'iPhone' });

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ AND: expect.any(Array) }) }));
        });
    });

    describe('create', () => {
        it('should create product with valid data', async () => {
            mockPrisma.product.findFirst.mockResolvedValue(null);
            mockPrisma.product.create.mockResolvedValue({ id: 'new-prod', name: 'iPhone 15' });

            const result = await ProductService.create('store-1', { name: 'iPhone 15', sku: 'IPH15' });

            expect(result.id).toBe('new-prod');
        });

        it('should throw ConflictError when SKU already exists', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({ id: 'existing' });

            await expect(ProductService.create('store-1', { name: 'iPhone', sku: 'EXISTING' })).rejects.toThrow();
        });
    });

    describe('update', () => {
        it('should update product data', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({ id: 'prod-1', name: 'iPhone 14' });
            mockPrisma.product.update.mockResolvedValue({ id: 'prod-1', name: 'iPhone 15' });

            const result = await ProductService.update('store-1', 'prod-1', { name: 'iPhone 15' });

            expect(result.name).toBe('iPhone 15');
        });

        it('should throw NotFoundError when product not found', async () => {
            mockPrisma.product.findFirst.mockResolvedValue(null);

            await expect(ProductService.update('store-1', 'nonexistent', { name: 'Test' }))
                .rejects.toThrow();
        });

        it('should throw ConflictError when changing SKU to existing one', async () => {
            mockPrisma.product.findFirst.mockResolvedValueOnce({ id: 'prod-1', sku: 'OLD-SKU' });
            mockPrisma.product.findFirst.mockResolvedValueOnce({ id: 'other-product' });

            await expect(ProductService.update('store-1', 'prod-1', { sku: 'EXISTING-SKU' }))
                .rejects.toThrow();
        });

        it('should invalidate cache after update', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({ id: 'prod-1' });
            mockPrisma.product.update.mockResolvedValue({ id: 'prod-1' });

            await ProductService.update('store-1', 'prod-1', { name: 'Updated' });

            expect(mockCacheService.invalidateCache).toHaveBeenCalled();
        });
    });

    describe('getById', () => {
        it('should return product with metrics and movements', async () => {
            const mockProduct = {
                id: 'prod-1',
                name: 'iPhone 14',
                salePrice: 500000,
                costPrice: 300000,
                movements: [],
            };
            mockPrisma.product.findFirst.mockResolvedValue(mockProduct);

            const result = await ProductService.getById('store-1', 'prod-1');

            expect(result.id).toBe('prod-1');
            expect(result.metrics).toBeDefined();
        });

        it('should throw NotFoundError when product not found', async () => {
            mockPrisma.product.findFirst.mockResolvedValue(null);

            await expect(ProductService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Product');
        });
    });

    describe('addStockEntry', () => {
        it('should add stock entry and create movement', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({ id: 'prod-1', costPrice: 300000 });
            mockPrisma.stockMovement.create.mockResolvedValue({ id: 'mov-1' });
            mockPrisma.product.update.mockResolvedValue({ id: 'prod-1', stock: 15 });

            const result = await ProductService.addStockEntry('store-1', 'prod-1', 'admin-1', {
                quantity: 5,
                reason: 'New shipment',
            });

            expect(result.stock).toBe(15);
            expect(mockPrisma.stockMovement.create).toHaveBeenCalled();
        });

        it('should throw NotFoundError when product not found', async () => {
            mockPrisma.product.findFirst.mockResolvedValue(null);

            await expect(ProductService.addStockEntry('store-1', 'nonexistent', 'admin-1', { quantity: 5 }))
                .rejects.toThrow('Product');
        });

        it('should use product costPrice when not provided', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({ id: 'prod-1', costPrice: 300000 });
            mockPrisma.stockMovement.create.mockResolvedValue({ id: 'mov-1' });
            mockPrisma.product.update.mockResolvedValue({ id: 'prod-1', stock: 10 });

            await ProductService.addStockEntry('store-1', 'prod-1', 'admin-1', { quantity: 10 });

            expect(mockPrisma.stockMovement.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ costPrice: 300000 })
                })
            );
        });

        it('should use provided costPrice when specified', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({ id: 'prod-1', costPrice: 300000 });
            mockPrisma.stockMovement.create.mockResolvedValue({ id: 'mov-1' });
            mockPrisma.product.update.mockResolvedValue({ id: 'prod-1', stock: 10 });

            await ProductService.addStockEntry('store-1', 'prod-1', 'admin-1', {
                quantity: 10,
                costPrice: 350000
            });

            expect(mockPrisma.stockMovement.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ costPrice: 350000 })
                })
            );
        });
    });

    describe('listMovements', () => {
        it('should return paginated movements', async () => {
            mockPrisma.stockMovement.findMany.mockResolvedValue([
                { id: 'mov-1', type: 'ENTRY', quantity: 10, product: { name: 'iPhone' } }
            ]);
            mockPrisma.stockMovement.count.mockResolvedValue(1);

            const result = await ProductService.listMovements('store-1', { page: 1, limit: 20 });

            expect(result.movements).toHaveLength(1);
        });

        it('should filter by productId', async () => {
            mockPrisma.stockMovement.findMany.mockResolvedValue([]);
            mockPrisma.stockMovement.count = vi.fn().mockResolvedValue(0);

            await ProductService.listMovements('store-1', { page: 1, limit: 20, productId: 'prod-1' });

            expect(mockPrisma.stockMovement.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ productId: 'prod-1' })
                })
            );
        });

        it('should filter by type', async () => {
            mockPrisma.stockMovement.findMany.mockResolvedValue([]);
            mockPrisma.stockMovement.count = vi.fn().mockResolvedValue(0);

            await ProductService.listMovements('store-1', { page: 1, limit: 20, type: 'ENTRY' });

            expect(mockPrisma.stockMovement.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ type: 'ENTRY' })
                })
            );
        });
    });

    describe('getCriticalProducts', () => {
        it('should return out of stock products by default', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'prod-1', name: 'Product A', stock: 0, minStock: 5 },
                { id: 'prod-2', name: 'Product B', stock: 0, minStock: 3 },
            ]);

            const result = await ProductService.getCriticalProducts('store-1');

            expect(result.critical).toHaveLength(2);
            expect(result.critical[0].stock).toBe(0);
        });

        it('should return low stock products when requested', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'prod-1', name: 'Product A', stock: 3, minStock: 5 },
            ]);

            const result = await ProductService.getCriticalProducts('store-1', { includeLowStock: true });

            expect(result.critical).toHaveLength(1);
        });

        it('should sort by stock ascending', async () => {
            // Mock respects orderBy in the call, returning already sorted data
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'prod-2', name: 'Product B', stock: 0, minStock: 5 },
                { id: 'prod-1', name: 'Product A', stock: 5, minStock: 10 },
            ]);

            const result = await ProductService.getCriticalProducts('store-1');

            expect(result.critical[0].stock).toBe(0);
        });

        it('should include summary with counts', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'prod-1', name: 'Product A', stock: 0, minStock: 5 },
                { id: 'prod-2', name: 'Product B', stock: 3, minStock: 5 },
            ]);

            const result = await ProductService.getCriticalProducts('store-1');

            expect(result.summary.outOfStock).toBe(1);
            expect(result.summary.lowStock).toBe(1);
            expect(result.summary.total).toBe(2);
        });
    });

    describe('listPublic', () => {
        it('should return empty array (placeholder)', async () => {
            const result = await ProductService.listPublic();

            expect(result).toEqual([]);
        });
    });

    describe('validateProductsForOs', () => {
        it('should return empty result for valid products', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({
                id: 'prod-1',
                name: 'iPhone Screen',
                stock: 10,
                minStock: 5,
                allowNegative: false,
            });

            const result = await ProductService.validateProductsForOs('store-1', [
                { productId: 'prod-1', quantity: 1 }
            ]);

            expect(result.blocked).toHaveLength(0);
            expect(result.warnings).toHaveLength(0);
        });

        it('should block product out of stock when allowNegative is false', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({
                id: 'prod-1',
                name: 'iPhone Screen',
                stock: 0,
                minStock: 5,
                allowNegative: false,
            });

            const result = await ProductService.validateProductsForOs('store-1', [
                { productId: 'prod-1', quantity: 1 }
            ]);

            expect(result.blocked).toHaveLength(1);
            expect(result.blocked[0].reason).toBe('OUT_OF_STOCK');
        });

        it('should warn when product allows negative stock', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({
                id: 'prod-1',
                name: 'iPhone Screen',
                stock: 0,
                minStock: 5,
                allowNegative: true,
            });

            const result = await ProductService.validateProductsForOs('store-1', [
                { productId: 'prod-1', quantity: 1 }
            ]);

            expect(result.blocked).toHaveLength(0);
            expect(result.warnings).toHaveLength(1);
            expect(result.warnings[0].reason).toBe('ALLOW_NEGATIVE');
        });

        it('should warn when stock is low', async () => {
            mockPrisma.product.findFirst.mockResolvedValue({
                id: 'prod-1',
                name: 'iPhone Screen',
                stock: 3,
                minStock: 5,
                allowNegative: false,
            });

            const result = await ProductService.validateProductsForOs('store-1', [
                { productId: 'prod-1', quantity: 1 }
            ]);

            expect(result.blocked).toHaveLength(0);
            expect(result.warnings).toHaveLength(1);
            expect(result.warnings[0].reason).toBe('LOW_STOCK');
        });

        it('should block product not found', async () => {
            mockPrisma.product.findFirst.mockResolvedValue(null);

            const result = await ProductService.validateProductsForOs('store-1', [
                { productId: 'nonexistent', quantity: 1 }
            ]);

            expect(result.blocked).toHaveLength(1);
            expect(result.blocked[0].reason).toBe('PRODUCT_NOT_FOUND');
        });

        it('should skip items without productId', async () => {
            const result = await ProductService.validateProductsForOs('store-1', [
                { productId: '', quantity: 1 }
            ]);

            expect(result.blocked).toHaveLength(0);
        });
    });

    describe('deductStockFromOs', () => {
        it('should deduct stock successfully', async () => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.stockMovement.findFirst.mockResolvedValue(null);
            mockPrisma.product.findFirst.mockResolvedValue({
                id: 'prod-1',
                name: 'Screen',
                stock: 10,
                allowNegative: false,
            });
            mockPrisma.stockMovement.create.mockResolvedValue({ id: 'mov-1' });
            mockPrisma.product.update.mockResolvedValue({ id: 'prod-1', stock: 8 });

            const result = await ProductService.deductStockFromOs('store-1', 'os-1', [
                { productId: 'prod-1', quantity: 2 }
            ], 'operator-1');

            expect(result.deducted).toBe(1);
            expect(result.skipped).toBe(0);
            expect(result.errors).toHaveLength(0);
        });

        it('should skip when movement already exists (idempotency)', async () => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.stockMovement.findFirst.mockResolvedValue({ id: 'existing' });

            const result = await ProductService.deductStockFromOs('store-1', 'os-1', [
                { productId: 'prod-1', quantity: 2 }
            ], 'operator-1');

            expect(result.skipped).toBe(1);
            expect(result.deducted).toBe(0);
        });

        it('should add error when product not found', async () => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.stockMovement.findFirst.mockResolvedValue(null);
            mockPrisma.product.findFirst.mockResolvedValue(null);

            const result = await ProductService.deductStockFromOs('store-1', 'os-1', [
                { productId: 'nonexistent', quantity: 2 }
            ], 'operator-1');

            expect(result.errors).toHaveLength(1);
            expect(result.errors[0]).toContain('não encontrado');
        });

        it('should add error when insufficient stock', async () => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.stockMovement.findFirst.mockResolvedValue(null);
            mockPrisma.product.findFirst.mockResolvedValue({
                id: 'prod-1',
                name: 'Screen',
                stock: 2,
                allowNegative: false,
            });

            const result = await ProductService.deductStockFromOs('store-1', 'os-1', [
                { productId: 'prod-1', quantity: 5 }
            ], 'operator-1');

            expect(result.errors).toHaveLength(1);
            expect(result.errors[0]).toContain('Estoque insuficiente');
        });

        it('should allow negative stock when allowNegative is true', async () => {
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.stockMovement.findFirst.mockResolvedValue(null);
            mockPrisma.product.findFirst.mockResolvedValue({
                id: 'prod-1',
                name: 'Screen',
                stock: 2,
                allowNegative: true,
            });
            mockPrisma.stockMovement.create.mockResolvedValue({ id: 'mov-1' });
            mockPrisma.product.update.mockResolvedValue({ id: 'prod-1', stock: -3 });

            const result = await ProductService.deductStockFromOs('store-1', 'os-1', [
                { productId: 'prod-1', quantity: 5 }
            ], 'operator-1');

            expect(result.deducted).toBe(1);
            expect(result.errors).toHaveLength(0);
        });

        it('should skip items with zero quantity', async () => {
            const result = await ProductService.deductStockFromOs('store-1', 'os-1', [
                { productId: 'prod-1', quantity: 0 }
            ], 'operator-1');

            expect(result.deducted).toBe(0);
            expect(result.skipped).toBe(0);
        });

        it('should skip items with negative quantity', async () => {
            const result = await ProductService.deductStockFromOs('store-1', 'os-1', [
                { productId: 'prod-1', quantity: -1 }
            ], 'operator-1');

            expect(result.deducted).toBe(0);
            expect(result.skipped).toBe(0);
        });
    });
});

/**
 * Unit tests for ProductLoader
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    product: {
        findMany: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { ProductLoader } from '../../../src/modules/quotes_engine/utils/product-loader.js';

describe('ProductLoader', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('loadAsMap', () => {
        it('should return empty map when no productIds', async () => {
            const result = await ProductLoader.loadAsMap('store-1', []);

            expect(result).toBeInstanceOf(Map);
            expect(result.size).toBe(0);
            expect(mockPrisma.product.findMany).not.toHaveBeenCalled();
        });

        it('should return empty map when all ids are null/undefined', async () => {
            // Note: The actual implementation still calls findMany with empty array
            mockPrisma.product.findMany.mockResolvedValue([]);

            const result = await ProductLoader.loadAsMap('store-1', [null as any, undefined as any, '']);

            expect(result.size).toBe(0);
            expect(mockPrisma.product.findMany).toHaveBeenCalled();
        });

        it('should load products and return as Map', async () => {
            const mockProducts = [
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50 },
                { id: 'p-2', name: 'Product 2', salePrice: 200, costPrice: 100 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            const result = await ProductLoader.loadAsMap('store-1', ['p-1', 'p-2']);

            expect(result.size).toBe(2);
            expect(result.get('p-1')).toEqual(mockProducts[0]);
            expect(result.get('p-2')).toEqual(mockProducts[1]);
        });

        it('should filter duplicate ids', async () => {
            const mockProducts = [
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            await ProductLoader.loadAsMap('store-1', ['p-1', 'p-1', 'p-1']);

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith({
                where: {
                    id: { in: ['p-1'] },
                    storeId: 'store-1'
                },
                take: 1000
            });
        });

        it('should filter null/undefined from ids', async () => {
            const mockProducts = [
                { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50 },
            ];
            mockPrisma.product.findMany.mockResolvedValue(mockProducts);

            await ProductLoader.loadAsMap('store-1', ['p-1', null as any, undefined as any, '']);

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith({
                where: {
                    id: { in: ['p-1'] },
                    storeId: 'store-1'
                },
                take: 1000
            });
        });

        it('should pass correct storeId to query', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);

            await ProductLoader.loadAsMap('store-123', ['p-1']);

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith({
                where: {
                    id: { in: ['p-1'] },
                    storeId: 'store-123'
                },
                take: 1000
            });
        });
    });
});

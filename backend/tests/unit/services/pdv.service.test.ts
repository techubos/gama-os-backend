/**
 * Unit tests for PdvServiceV2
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

vi.mock('../../../src/modules/pdv_v2/engine/financial.engine.js', () => ({
    FinancialEngineV2: {
        calculate: vi.fn(),
    },
}));

import { PdvServiceV2 } from '../../../src/modules/pdv_v2/pdv.service.js';
import { FinancialEngineV2 } from '../../../src/modules/pdv_v2/engine/financial.engine.js';

describe('PdvServiceV2', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('calculate', () => {
        it('should fetch product costs and delegate to FinancialEngineV2', async () => {
            const mockProducts = [
                { id: 'prod-1', costPrice: 500 },
                { id: 'prod-2', costPrice: 200 },
            ];
            const mockResult = {
                subtotal: 1000,
                total: 950,
                profit: 250,
            };

            mockPrisma.product.findMany.mockResolvedValue(mockProducts);
            vi.mocked(FinancialEngineV2.calculate).mockReturnValue(mockResult);

            const result = await PdvServiceV2.calculate('store-1', {
                items: [
                    { productId: 'prod-1', price: 600, quantity: 1 },
                    { productId: 'prod-2', price: 400, quantity: 1 },
                ],
                payments: [],
                discount: 5,
            });

            expect(result).toEqual(mockResult);
            expect(mockPrisma.product.findMany).toHaveBeenCalledWith({
                where: { id: { in: ['prod-1', 'prod-2'] }, storeId: 'store-1' },
                select: { id: true, costPrice: true },
                take: 100,
            });
        });

        it('should build correct productCosts map', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'prod-1', costPrice: 500 },
                { id: 'prod-2', costPrice: 200 },
            ]);
            vi.mocked(FinancialEngineV2.calculate).mockReturnValue({ subtotal: 0, total: 0, profit: 0 });

            await PdvServiceV2.calculate('store-1', {
                items: [
                    { productId: 'prod-1', price: 600, quantity: 1 },
                    { productId: 'prod-2', price: 400, quantity: 1 },
                ],
                payments: [],
            });

            expect(vi.mocked(FinancialEngineV2.calculate)).toHaveBeenCalledWith(
                expect.objectContaining({
                    productCosts: { 'prod-1': 500, 'prod-2': 200 },
                })
            );
        });

        it('should filter out custom product IDs', async () => {
            mockPrisma.product.findMany.mockResolvedValue([
                { id: 'prod-1', costPrice: 500 },
            ]);
            vi.mocked(FinancialEngineV2.calculate).mockReturnValue({ subtotal: 0, total: 0, profit: 0 });

            await PdvServiceV2.calculate('store-1', {
                items: [
                    { productId: 'custom-item-1', price: 100 },
                    { productId: 'prod-1', price: 600 },
                ],
                payments: [],
            });

            expect(mockPrisma.product.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: { in: ['prod-1'] }, storeId: 'store-1' },
                })
            );
        });

        it('should pass trade-in value to engine', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            vi.mocked(FinancialEngineV2.calculate).mockReturnValue({ subtotal: 0, total: 0, profit: 0 });

            await PdvServiceV2.calculate('store-1', {
                items: [],
                payments: [],
                tradeIn: { value: 500 },
            });

            expect(vi.mocked(FinancialEngineV2.calculate)).toHaveBeenCalledWith(
                expect.objectContaining({
                    tradeInValue: 500,
                })
            );
        });

        it('should pass global discount to engine', async () => {
            mockPrisma.product.findMany.mockResolvedValue([]);
            vi.mocked(FinancialEngineV2.calculate).mockReturnValue({ subtotal: 0, total: 0, profit: 0 });

            await PdvServiceV2.calculate('store-1', {
                items: [],
                payments: [],
                discount: 10,
            });

            expect(vi.mocked(FinancialEngineV2.calculate)).toHaveBeenCalledWith(
                expect.objectContaining({
                    globalDiscountPct: 10,
                })
            );
        });
    });
});

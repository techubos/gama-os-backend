/**
 * Unit tests for ConversionEngine
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockTx = vi.hoisted(() => ({
    quote: {
        findUnique: vi.fn(),
        update: vi.fn(),
    },
    serviceOrder: {
        create: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockTx,
}));

vi.mock('../../../src/modules/quotes_engine/utils/product-loader.js', () => ({
    ProductLoader: {
        loadAsMap: vi.fn().mockResolvedValue(new Map()),
    },
}));

vi.mock('../../../src/services/sequence.service.js', () => ({
    SequenceService: {
        getNextNumber: vi.fn().mockResolvedValue(1),
    },
}));

import { ConversionEngine } from '../../../src/modules/quotes_engine/engines/conversion.engine.js';

describe('ConversionEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('convertToOrder', () => {
        it('should throw error when quote not found', async () => {
            mockTx.quote.findUnique.mockResolvedValue(null);

            await expect(ConversionEngine.convertToOrder(mockTx, 'store-1', 'nonexistent', 'user-1', 'scenario-1'))
                .rejects.toThrow('Orçamento não encontrado');
        });

        it('should throw error when scenario not found in quote', async () => {
            mockTx.quote.findUnique.mockResolvedValue({
                id: 'q-1',
                storeId: 'store-1',
                clientId: 'client-1',
                scenarios: []
            });

            await expect(ConversionEngine.convertToOrder(mockTx, 'store-1', 'q-1', 'user-1', 'nonexistent'))
                .rejects.toThrow('Cenário não encontrado no orçamento');
        });

        it('should throw error when quote has no client', async () => {
            mockTx.quote.findUnique.mockResolvedValue({
                id: 'q-1',
                storeId: 'store-1',
                clientId: null,
                scenarios: [{ id: 's-1', items: [] }]
            });

            await expect(ConversionEngine.convertToOrder(mockTx, 'store-1', 'q-1', 'user-1', 's-1'))
                .rejects.toThrow('cliente vinculado');
        });

        it('should convert quote to service order', async () => {
            const mockQuote = {
                id: 'q-1',
                storeId: 'store-1',
                clientId: 'client-1',
                deviceBrand: 'Apple',
                deviceModel: 'iPhone 14',
                deviceImei: '123456',
                issue: 'Screen broken',
                diagnosis: 'Cracked screen',
                notes: 'Customer requested urgent',
                scenarios: [{
                    id: 's-1',
                    items: [
                        { productId: 'p-1', type: 'PRODUCT', description: 'Screen', price: 500, quantity: 1, costPrice: 200 },
                        { productId: null, type: 'SERVICE', description: 'Labor', price: 100, quantity: 1, costPrice: 0 }
                    ],
                    discount: 0,
                    netAmount: 600
                }]
            };

            const mockServiceOrder = {
                id: 'so-1',
                osNumber: 1,
                status: 'OPEN',
                totalAmount: 600
            };

            mockTx.quote.findUnique.mockResolvedValue(mockQuote);
            mockTx.serviceOrder.create.mockResolvedValue(mockServiceOrder);
            mockTx.quote.update.mockResolvedValue({ ...mockQuote, status: 'CONVERTED' });

            const result = await ConversionEngine.convertToOrder(mockTx, 'store-1', 'q-1', 'user-1', 's-1');

            expect(result.id).toBe('so-1');
            expect(mockTx.quote.update).toHaveBeenCalledWith({
                where: { id: 'q-1', storeId: 'store-1' },
                data: { status: 'CONVERTED', lastContactAt: expect.any(Date) }
            });
        });

        it('should calculate labor and parts costs correctly', async () => {
            const mockQuote = {
                id: 'q-1',
                storeId: 'store-1',
                clientId: 'client-1',
                scenarios: [{
                    id: 's-1',
                    items: [
                        { productId: 'p-1', type: 'PRODUCT', description: 'Part 1', price: 300, quantity: 2, costPrice: 150 },
                        { productId: 'p-2', type: 'PRODUCT', description: 'Part 2', price: 200, quantity: 1, costPrice: 100 },
                        { productId: null, type: 'SERVICE', description: 'Labor', price: 150, quantity: 1, costPrice: 0 }
                    ],
                    discount: 50,
                    netAmount: 600
                }]
            };

            mockTx.quote.findUnique.mockResolvedValue(mockQuote);
            mockTx.serviceOrder.create.mockImplementation(async ({ data }: any) => {
                return {
                    id: 'so-1',
                    osNumber: 1,
                    laborCost: data.laborCost,
                    partsCost: data.partsCost,
                    totalAmount: data.totalAmount
                };
            });

            const result = await ConversionEngine.convertToOrder(mockTx, 'store-1', 'q-1', 'user-1', 's-1');

            expect(result.laborCost).toBe(150); // SERVICE items
            expect(result.partsCost).toBe(800); // 300*2 + 200*1 = 800
        });

        it('should handle quote with only products', async () => {
            const mockQuote = {
                id: 'q-1',
                storeId: 'store-1',
                clientId: 'client-1',
                scenarios: [{
                    id: 's-1',
                    items: [
                        { productId: 'p-1', type: 'PRODUCT', description: 'Product', price: 500, quantity: 1, costPrice: 250 }
                    ],
                    discount: 0,
                    netAmount: 500
                }]
            };

            mockTx.quote.findUnique.mockResolvedValue(mockQuote);
            mockTx.serviceOrder.create.mockResolvedValue({
                id: 'so-1',
                osNumber: 1,
                laborCost: 0,
                partsCost: 500,
                totalAmount: 500
            });

            const result = await ConversionEngine.convertToOrder(mockTx, 'store-1', 'q-1', 'user-1', 's-1');

            expect(result.laborCost).toBe(0);
            expect(result.partsCost).toBe(500);
        });

        it('should handle quote with only services', async () => {
            const mockQuote = {
                id: 'q-1',
                storeId: 'store-1',
                clientId: 'client-1',
                scenarios: [{
                    id: 's-1',
                    items: [
                        { productId: null, type: 'SERVICE', description: 'Repair', price: 300, quantity: 1, costPrice: 0 }
                    ],
                    discount: 0,
                    netAmount: 300
                }]
            };

            mockTx.quote.findUnique.mockResolvedValue(mockQuote);
            mockTx.serviceOrder.create.mockResolvedValue({
                id: 'so-1',
                osNumber: 1,
                laborCost: 300,
                partsCost: 0,
                totalAmount: 300
            });

            const result = await ConversionEngine.convertToOrder(mockTx, 'store-1', 'q-1', 'user-1', 's-1');

            expect(result.laborCost).toBe(300);
            expect(result.partsCost).toBe(0);
        });
    });
});

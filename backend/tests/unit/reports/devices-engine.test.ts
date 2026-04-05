/**
 * Unit tests for DevicesEngine (reports_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    sale: { findMany: vi.fn() },
    deviceUnit: {
        count: vi.fn(),
        aggregate: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { DevicesEngine } from '../../../src/modules/reports_engine/engines/devices.engine.js';

describe('DevicesEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getDevicesReport', () => {
        it('should return devices grouped by brand and model', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([
                {
                    items: [
                        {
                            productId: 'p-1',
                            quantity: 2,
                            unitPrice: 500000,
                            product: { brand: 'Apple', model: 'iPhone 14' }
                        }
                    ]
                },
                {
                    items: [
                        {
                            productId: 'p-2',
                            quantity: 1,
                            unitPrice: 300000,
                            product: { brand: 'Samsung', model: 'Galaxy S23' }
                        }
                    ]
                }
            ]);

            const result = await DevicesEngine.getDevicesReport('store-1', '2026-01-01', '2026-01-31');

            expect(result).toHaveLength(2);
            expect(result[0].brand).toBe('Apple');
            expect(result[0].model).toBe('iPhone 14');
            expect(result[0].count).toBe(2);
            expect(result[0].revenue).toBe(10000); // 500000 * 2 / 100 = 10000
        });

        it('should aggregate multiple sales of same device', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([
                {
                    items: [
                        {
                            productId: 'p-1',
                            quantity: 1,
                            unitPrice: 500000,
                            product: { brand: 'Apple', model: 'iPhone 14' }
                        }
                    ]
                },
                {
                    items: [
                        {
                            productId: 'p-1',
                            quantity: 2,
                            unitPrice: 500000,
                            product: { brand: 'Apple', model: 'iPhone 14' }
                        }
                    ]
                }
            ]);

            const result = await DevicesEngine.getDevicesReport('store-1');

            expect(result).toHaveLength(1);
            expect(result[0].count).toBe(3);
            expect(result[0].revenue).toBe(15000); // 500000 * 3 / 100
        });

        it('should return empty array when no devices', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);

            const result = await DevicesEngine.getDevicesReport('store-1');

            expect(result).toHaveLength(0);
        });

        it('should sort by revenue descending', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([
                {
                    items: [
                        {
                            productId: 'p-1',
                            quantity: 1,
                            unitPrice: 200000,
                            product: { brand: 'Samsung', model: 'Galaxy' }
                        }
                    ]
                },
                {
                    items: [
                        {
                            productId: 'p-2',
                            quantity: 1,
                            unitPrice: 1000000,
                            product: { brand: 'Apple', model: 'iPhone' }
                        }
                    ]
                }
            ]);

            const result = await DevicesEngine.getDevicesReport('store-1');

            expect(result[0].brand).toBe('Apple');
            expect(result[0].revenue).toBe(10000);
        });

        it('should use "Unknown" when brand or model is null', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([
                {
                    items: [
                        {
                            productId: 'p-1',
                            quantity: 1,
                            unitPrice: 300000,
                            product: { brand: null, model: null }
                        }
                    ]
                }
            ]);

            const result = await DevicesEngine.getDevicesReport('store-1');

            expect(result[0].brand).toBe('Unknown');
            expect(result[0].model).toBe('Unknown');
        });
    });

    describe('getDevicesStats', () => {
        it('should return device statistics', async () => {
            mockPrisma.deviceUnit.count
                .mockResolvedValueOnce(50)  // totalDevices
                .mockResolvedValueOnce(5)   // lowStockDevices
                .mockResolvedValueOnce(2);  // outOfStockDevices

            mockPrisma.deviceUnit.aggregate.mockResolvedValue({
                _sum: { salePrice: 25000000 }
            });

            const result = await DevicesEngine.getDevicesStats('store-1');

            expect(result.totalDevices).toBe(50);
            expect(result.lowStockDevices).toBe(5);
            expect(result.outOfStockDevices).toBe(2);
            expect(result.totalValue).toBe(250000); // 25000000 / 100
        });

        it('should return zeros when no devices', async () => {
            mockPrisma.deviceUnit.count
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0);

            mockPrisma.deviceUnit.aggregate.mockResolvedValue({
                _sum: { salePrice: null }
            });

            const result = await DevicesEngine.getDevicesStats('store-1');

            expect(result.totalDevices).toBe(0);
            expect(result.lowStockDevices).toBe(0);
            expect(result.outOfStockDevices).toBe(0);
            expect(result.totalValue).toBe(0);
        });
    });
});

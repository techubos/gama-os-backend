/**
 * Unit tests for DevicePurchaseService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    $transaction: vi.fn(),
    deviceUnit: {
        findFirst: vi.fn(),
        create: vi.fn(),
    },
    devicePurchase: {
        create: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { DevicePurchaseService } from '../../../src/modules/devices/purchase.service.js';

describe('DevicePurchaseService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('create', () => {
        it('should create purchase with device unit', async () => {
            const mockDeviceUnit = { id: 'du-1', brand: 'Apple', model: 'iPhone 13' };
            const mockPurchase = { id: 'p-1', deviceUnitId: 'du-1', paidAmount: 2500 };

            mockPrisma.deviceUnit.findFirst.mockResolvedValue(null);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.deviceUnit.create.mockResolvedValue(mockDeviceUnit);
            mockPrisma.devicePurchase.create.mockResolvedValue(mockPurchase);

            const result = await DevicePurchaseService.create('store-1', 'user-1', {
                brand: 'Apple',
                model: 'iPhone 13',
                condition: 'EXCELLENT',
                costPrice: 2500,
                expectedSalePrice: 3500,
                sellerName: 'John Seller',
                sellerCpf: '12345678900',
            });

            expect(result.deviceUnit).toEqual(mockDeviceUnit);
            expect(result.purchase).toEqual(mockPurchase);
            expect(mockPrisma.deviceUnit.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    brand: 'Apple',
                    model: 'iPhone 13',
                    status: 'AVAILABLE',
                    costPrice: 2500,
                })
            });
        });

        it('should throw error when IMEI already exists', async () => {
            mockPrisma.deviceUnit.findFirst.mockResolvedValue({ id: 'existing-du' });

            await expect(DevicePurchaseService.create('store-1', 'user-1', {
                brand: 'Apple',
                model: 'iPhone 13',
                condition: 'EXCELLENT',
                costPrice: 2500,
                imei: '123456789',
            })).rejects.toThrow('IMEI');
        });

        it('should create purchase without IMEI', async () => {
            const mockDeviceUnit = { id: 'du-1' };
            const mockPurchase = { id: 'p-1' };

            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.deviceUnit.create.mockResolvedValue(mockDeviceUnit);
            mockPrisma.devicePurchase.create.mockResolvedValue(mockPurchase);

            const result = await DevicePurchaseService.create('store-1', 'user-1', {
                brand: 'Samsung',
                model: 'Galaxy S21',
                condition: 'GOOD',
                costPrice: 1500,
            });

            expect(result.deviceUnit).toBeDefined();
            expect(mockPrisma.deviceUnit.findFirst).not.toHaveBeenCalled();
        });
    });

    describe('list', () => {
        it('should return paginated purchases', async () => {
            const mockItems = [
                { id: 'p-1', deviceUnit: { brand: 'Apple' } },
                { id: 'p-2', deviceUnit: { brand: 'Samsung' } },
            ];

            mockPrisma.devicePurchase.findMany.mockResolvedValue(mockItems);
            mockPrisma.devicePurchase.count.mockResolvedValue(2);

            const result = await DevicePurchaseService.list('store-1', { page: 1, limit: 20 });

            expect(result.items).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should use default pagination values', async () => {
            mockPrisma.devicePurchase.findMany.mockResolvedValue([]);
            mockPrisma.devicePurchase.count.mockResolvedValue(0);

            await DevicePurchaseService.list('store-1', {});

            expect(mockPrisma.devicePurchase.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    skip: 0,
                    take: 20,
                })
            );
        });
    });
});

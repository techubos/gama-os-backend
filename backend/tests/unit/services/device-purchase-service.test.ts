/**
 * Unit tests for DevicePurchaseService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    deviceUnit: {
        findFirst: vi.fn(),
        create: vi.fn(),
    },
    devicePurchase: {
        findMany: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
    },
    $transaction: vi.fn(),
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
        it('should create a device purchase', async () => {
            const mockDevice = { id: 'dev-1', brand: 'Apple' };
            const mockPurchase = { id: 'pur-1', deviceUnitId: 'dev-1' };

            mockPrisma.deviceUnit.findFirst.mockResolvedValue(null);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.deviceUnit.create.mockResolvedValue(mockDevice);
            mockPrisma.devicePurchase.create.mockResolvedValue(mockPurchase);

            const result = await DevicePurchaseService.create('store-1', 'user-1', {
                brand: 'Apple',
                model: 'iPhone 14',
                condition: 'USED',
                sellerName: 'John',
                sellerCpf: '12345678900',
                costPrice: 2000,
                expectedSalePrice: 3000,
            });

            expect(result.deviceUnit).toEqual(mockDevice);
            expect(result.purchase).toEqual(mockPurchase);
        });

        it('should throw error when IMEI already exists', async () => {
            mockPrisma.deviceUnit.findFirst.mockResolvedValue({ id: 'existing' });

            await expect(DevicePurchaseService.create('store-1', 'user-1', {
                brand: 'Apple',
                model: 'iPhone 14',
                condition: 'USED',
                imei: '123456789012345',
                sellerName: 'John',
                sellerCpf: '12345678900',
                costPrice: 2000,
                expectedSalePrice: 3000,
            })).rejects.toThrow('Já existe um aparelho cadastrado com este IMEI');
        });
    });

    describe('list', () => {
        it('should list purchases with pagination', async () => {
            const mockPurchases = [
                { id: 'pur-1', sellerName: 'John', deviceUnit: { brand: 'Apple' } },
                { id: 'pur-2', sellerName: 'Jane', deviceUnit: { brand: 'Samsung' } },
            ];
            mockPrisma.devicePurchase.findMany.mockResolvedValue(mockPurchases);
            mockPrisma.devicePurchase.count.mockResolvedValue(2);

            const result = await DevicePurchaseService.list('store-1', { page: 1, limit: 20 });

            expect(result.items).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should search by seller name', async () => {
            mockPrisma.devicePurchase.findMany.mockResolvedValue([]);
            mockPrisma.devicePurchase.count.mockResolvedValue(0);

            await DevicePurchaseService.list('store-1', { search: 'John' });

            expect(mockPrisma.devicePurchase.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { sellerName: { contains: 'John', mode: 'insensitive' } }
                        ])
                    })
                })
            );
        });
    });
});

/**
 * Unit tests for DeviceService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    deviceUnit: {
        create: vi.fn(),
        update: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
    },
    $transaction: vi.fn(),
}));

vi.mock('/../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { DeviceService }
        create: vi.fn(),
        update: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { DeviceService } from '../../../src/modules/devices/device.service.js';

describe('DeviceService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('create', () => {
        it('should create a device', async () => {
            const mockDevice = {
                id: 'dev-1',
                brand: 'Apple',
                model: 'iPhone 14',
                status: 'AVAILABLE',
            };
            mockPrisma.deviceUnit.create.mockResolvedValue(mockDevice);

            const result = await DeviceService.create('store-1', {
                brand: 'Apple',
                model: 'iPhone 14',
                condition: 'NEW',
                status: 'AVAILABLE',
                costPrice: 3000,
                salePrice: 5000,
            });

            expect(result).toEqual(mockDevice);
        });
    });

    describe('update', () => {
        it('should update a device', async () => {
            const mockDevice = { id: 'dev-1', brand: 'Apple' };
            mockPrisma.deviceUnit.findFirst.mockResolvedValue(mockDevice);
            mockPrisma.deviceUnit.update.mockResolvedValue({ ...mockDevice, brand: 'Samsung' });

            const result = await DeviceService.update('store-1', 'dev-1', { brand: 'Samsung' });

            expect(result.brand).toBe('Samsung');
        });

        it('should throw NotFoundError when device not found', async () => {
            mockPrisma.deviceUnit.findFirst.mockResolvedValue(null);

            await expect(DeviceService.update('store-1', 'nonexistent', { brand: 'Samsung' }))
                .rejects.toThrow('Aparelho');
        });
    });

    describe('getById', () => {
        it('should return device when found', async () => {
            const mockDevice = { id: 'dev-1', brand: 'Apple', product: { name: 'iPhone' } };
            mockPrisma.deviceUnit.findFirst.mockResolvedValue(mockDevice);

            const result = await DeviceService.getById('store-1', 'dev-1');

            expect(result).toEqual(mockDevice);
        });

        it('should throw NotFoundError when device not found', async () => {
            mockPrisma.deviceUnit.findFirst.mockResolvedValue(null);

            await expect(DeviceService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Aparelho');
        });
    });

    describe('list', () => {
        it('should list devices with pagination', async () => {
            const mockDevices = [
                { id: 'dev-1', brand: 'Apple' },
                { id: 'dev-2', brand: 'Samsung' },
            ];
            mockPrisma.deviceUnit.findMany.mockResolvedValue(mockDevices);
            mockPrisma.deviceUnit.count.mockResolvedValue(2);

            const result = await DeviceService.list('store-1', { page: 1, limit: 20 });

            expect(result.items).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should filter by status', async () => {
            mockPrisma.deviceUnit.findMany.mockResolvedValue([]);
            mockPrisma.deviceUnit.count.mockResolvedValue(0);

            await DeviceService.list('store-1', { status: 'AVAILABLE' });

            expect(mockPrisma.deviceUnit.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ status: 'AVAILABLE' })
                })
            );
        });

        it('should search by brand or model', async () => {
            mockPrisma.deviceUnit.findMany.mockResolvedValue([]);
            mockPrisma.deviceUnit.count.mockResolvedValue(0);

            await DeviceService.list('store-1', { search: 'iPhone' });

            expect(mockPrisma.deviceUnit.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { brand: { contains: 'iPhone', mode: 'insensitive' } }
                        ])
                    })
                })
            );
        });

        it('should filter by brand', async () => {
            mockPrisma.deviceUnit.findMany.mockResolvedValue([]);
            mockPrisma.deviceUnit.count.mockResolvedValue(0);

            await DeviceService.list('store-1', { brand: 'Apple' });

            expect(mockPrisma.deviceUnit.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ brand: { contains: 'Apple', mode: 'insensitive' } })
                })
            );
        });
    });
});

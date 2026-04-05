/**
 * Unit tests for DeviceTradeInService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    $transaction: vi.fn(),
    deviceUnit: {
        create: vi.fn(),
    },
    deviceTradeIn: {
        create: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { DeviceTradeInService } from '../../../src/modules/devices/tradein.service.js';

describe('DeviceTradeInService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('create', () => {
        it('should create trade-in with device unit', async () => {
            const mockDeviceUnit = { id: 'du-1', brand: 'Apple', model: 'iPhone 13' };
            const mockTradeIn = { id: 'ti-1', deviceUnitId: 'du-1', creditValue: 1500 };

            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.deviceUnit.create.mockResolvedValue(mockDeviceUnit);
            mockPrisma.deviceTradeIn.create.mockResolvedValue(mockTradeIn);

            const result = await DeviceTradeInService.create('store-1', {
                brand: 'Apple',
                model: 'iPhone 13',
                condition: 'GOOD',
                creditValue: 1500,
            });

            expect(result.deviceUnit).toEqual(mockDeviceUnit);
            expect(result.tradeIn).toEqual(mockTradeIn);
            expect(mockPrisma.deviceUnit.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    brand: 'Apple',
                    model: 'iPhone 13',
                    status: 'TRADE_IN',
                    costPrice: 1500,
                })
            });
        });

        it('should create trade-in with optional fields', async () => {
            const mockDeviceUnit = { id: 'du-1' };
            const mockTradeIn = { id: 'ti-1', clientId: 'client-1' };

            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.deviceUnit.create.mockResolvedValue(mockDeviceUnit);
            mockPrisma.deviceTradeIn.create.mockResolvedValue(mockTradeIn);

            const result = await DeviceTradeInService.create('store-1', {
                brand: 'Samsung',
                model: 'Galaxy S21',
                color: 'Black',
                storage: '256GB',
                imei: '123456789',
                condition: 'EXCELLENT',
                creditValue: 2000,
                clientId: 'client-1',
                notes: 'Customer traded in old phone',
            });

            expect(result.tradeIn.clientId).toBe('client-1');
        });
    });

    describe('list', () => {
        it('should return paginated trade-ins', async () => {
            const mockItems = [
                { id: 'ti-1', deviceUnit: { brand: 'Apple' }, client: { name: 'John' } },
                { id: 'ti-2', deviceUnit: { brand: 'Samsung' }, client: null },
            ];

            mockPrisma.deviceTradeIn.findMany.mockResolvedValue(mockItems);
            mockPrisma.deviceTradeIn.count.mockResolvedValue(2);

            const result = await DeviceTradeInService.list('store-1', { page: 1, limit: 20 });

            expect(result.items).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
            expect(result.pagination.page).toBe(1);
        });

        it('should filter by search term', async () => {
            mockPrisma.deviceTradeIn.findMany.mockResolvedValue([]);
            mockPrisma.deviceTradeIn.count.mockResolvedValue(0);

            await DeviceTradeInService.list('store-1', { search: 'iPhone' });

            expect(mockPrisma.deviceTradeIn.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { deviceUnit: { brand: { contains: 'iPhone', mode: 'insensitive' } } },
                            { deviceUnit: { model: { contains: 'iPhone', mode: 'insensitive' } } },
                        ])
                    })
                })
            );
        });

        it('should use default pagination values', async () => {
            mockPrisma.deviceTradeIn.findMany.mockResolvedValue([]);
            mockPrisma.deviceTradeIn.count.mockResolvedValue(0);

            await DeviceTradeInService.list('store-1', {});

            expect(mockPrisma.deviceTradeIn.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    skip: 0,
                    take: 20,
                })
            );
        });

        it('should calculate correct pagination', async () => {
            mockPrisma.deviceTradeIn.findMany.mockResolvedValue([{ id: 'ti-1' }]);
            mockPrisma.deviceTradeIn.count.mockResolvedValue(25);

            const result = await DeviceTradeInService.list('store-1', { page: 2, limit: 10 });

            expect(result.pagination.totalPages).toBe(3);
            expect(mockPrisma.deviceTradeIn.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    skip: 10,
                    take: 10,
                })
            );
        });
    });
});

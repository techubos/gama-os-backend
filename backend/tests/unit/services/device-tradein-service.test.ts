/**
 * Unit tests for DeviceTradeInService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    deviceUnit: {
        create: vi.fn(),
    },
    deviceTradeIn: {
        findMany: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
    },
    $transaction: vi.fn(),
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
        it('should create a trade-in', async () => {
            const mockDevice = { id: 'dev-1', brand: 'Apple' };
            const mockTradeIn = { id: 'ti-1', deviceUnitId: 'dev-1', creditValue: 1500 };

            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.deviceUnit.create.mockResolvedValue(mockDevice);
            mockPrisma.deviceTradeIn.create.mockResolvedValue(mockTradeIn);

            const result = await DeviceTradeInService.create('store-1', {
                brand: 'Apple',
                model: 'iPhone 14',
                condition: 'GOOD',
                creditValue: 1500,
            });

            expect(result.deviceUnit).toEqual(mockDevice);
            expect(result.tradeIn).toEqual(mockTradeIn);
        });

        it('should set status to TRADE_IN', async () => {
            const mockDevice = { id: 'dev-1', status: 'TRADE_IN' };
            const mockTradeIn = { id: 'ti-1', deviceUnitId: 'dev-1' };

            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.deviceUnit.create.mockResolvedValue(mockDevice);
            mockPrisma.deviceTradeIn.create.mockResolvedValue(mockTradeIn);

            await DeviceTradeInService.create('store-1', {
                brand: 'Apple',
                model: 'iPhone 14',
                condition: 'GOOD',
                creditValue: 1500,
            });

            expect(mockPrisma.deviceUnit.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ status: 'TRADE_IN' })
                })
            );
        });
    });

    describe('list', () => {
        it('should list trade-ins with pagination', async () => {
            const mockTradeIns = [
                { id: 'ti-1', deviceUnit: { brand: 'Apple' } },
                { id: 'ti-2', deviceUnit: { brand: 'Samsung' } },
            ];
            mockPrisma.deviceTradeIn.findMany.mockResolvedValue(mockTradeIns);
            mockPrisma.deviceTradeIn.count.mockResolvedValue(2);

            const result = await DeviceTradeInService.list('store-1', { page: 1, limit: 20 });

            expect(result.items).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should search by device brand', async () => {
            mockPrisma.deviceTradeIn.findMany.mockResolvedValue([]);
            mockPrisma.deviceTradeIn.count.mockResolvedValue(0);

            await DeviceTradeInService.list('store-1', { search: 'Apple' });

            expect(mockPrisma.deviceTradeIn.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { deviceUnit: { brand: { contains: 'Apple', mode: 'insensitive' } } }
                        ])
                    })
                })
            );
        });

        it('should include deviceUnit, client, and sale', async () => {
            mockPrisma.deviceTradeIn.findMany.mockResolvedValue([]);
            mockPrisma.deviceTradeIn.count.mockResolvedValue(0);

            await DeviceTradeInService.list('store-1', {});

            expect(mockPrisma.deviceTradeIn.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    include: { deviceUnit: true, client: true, sale: true }
                })
            );
        });
    });
});

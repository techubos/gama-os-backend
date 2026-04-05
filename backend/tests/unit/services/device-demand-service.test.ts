/**
 * Unit tests for DeviceDemandService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    deviceDemand: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        count: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { DeviceDemandService } from '../../../src/modules/device-demands/demand.service.js';

describe('DeviceDemandService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('create', () => {
        it('should create a demand', async () => {
            const mockDemand = {
                id: 'demand-1',
                storeId: 'store-1',
                createdById: 'user-1',
                brand: 'Apple',
                model: 'iPhone',
                status: 'PENDING',
            };
            mockPrisma.deviceDemand.create.mockResolvedValue(mockDemand);

            const result = await DeviceDemandService.create('store-1', 'user-1', {
                brand: 'Apple',
                model: 'iPhone',
            });

            expect(result).toEqual(mockDemand);
            expect(mockPrisma.deviceDemand.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    createdById: 'user-1',
                    brand: 'Apple',
                    model: 'iPhone',
                }),
            });
        });

        it('should create demand with optional fields', async () => {
            const mockDemand = {
                id: 'demand-1',
                storeId: 'store-1',
                clientId: 'client-1',
                brand: 'Samsung',
                model: 'Galaxy S21',
                color: 'Black',
                storage: '256GB',
                desiredPrice: 30000,
                maxPrice: 35000,
            };
            mockPrisma.deviceDemand.create.mockResolvedValue(mockDemand);

            const result = await DeviceDemandService.create('store-1', 'user-1', {
                clientId: 'client-1',
                brand: 'Samsung',
                model: 'Galaxy S21',
                color: 'Black',
                storage: '256GB',
                desiredPrice: 30000,
                maxPrice: 35000,
            });

            expect(result).toEqual(mockDemand);
        });

        it('should create demand with notes', async () => {
            mockPrisma.deviceDemand.create.mockResolvedValue({ id: 'demand-1' });

            await DeviceDemandService.create('store-1', 'user-1', {
                brand: 'Apple',
                model: 'iPhone',
                notes: 'Customer wants blue color',
            });

            expect(mockPrisma.deviceDemand.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    notes: 'Customer wants blue color',
                }),
            });
        });
    });

    describe('update', () => {
        it('should update demand status', async () => {
            const mockDemand = { id: 'demand-1', status: 'PENDING' };
            const updatedDemand = { ...mockDemand, status: 'FULFILLED' };
            mockPrisma.deviceDemand.findFirst.mockResolvedValue(mockDemand);
            mockPrisma.deviceDemand.update.mockResolvedValue(updatedDemand);

            const result = await DeviceDemandService.update('store-1', 'demand-1', {
                status: 'FULFILLED',
            });

            expect(result.status).toBe('FULFILLED');
        });

        it('should update demand notes', async () => {
            const mockDemand = { id: 'demand-1', notes: 'Old notes' };
            mockPrisma.deviceDemand.findFirst.mockResolvedValue(mockDemand);
            mockPrisma.deviceDemand.update.mockResolvedValue({ ...mockDemand, notes: 'New notes' });

            await DeviceDemandService.update('store-1', 'demand-1', {
                notes: 'New notes',
            });

            expect(mockPrisma.deviceDemand.update).toHaveBeenCalledWith({
                where: { id: 'demand-1' },
                data: { notes: 'New notes' },
            });
        });

        it('should throw NotFoundError when demand not found', async () => {
            mockPrisma.deviceDemand.findFirst.mockResolvedValue(null);

            await expect(DeviceDemandService.update('store-1', 'nonexistent', { status: 'FULFILLED' }))
                .rejects.toThrow('Demanda');
        });
    });

    describe('list', () => {
        it('should return paginated demands', async () => {
            const mockDemands = [
                { id: 'd-1', brand: 'Apple', model: 'iPhone' },
                { id: 'd-2', brand: 'Samsung', model: 'Galaxy' },
            ];
            mockPrisma.deviceDemand.findMany.mockResolvedValue(mockDemands);
            mockPrisma.deviceDemand.count.mockResolvedValue(2);

            const result = await DeviceDemandService.list('store-1', {});

            expect(result.items).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should filter by status', async () => {
            mockPrisma.deviceDemand.findMany.mockResolvedValue([]);
            mockPrisma.deviceDemand.count.mockResolvedValue(0);

            await DeviceDemandService.list('store-1', { status: 'PENDING' });

            expect(mockPrisma.deviceDemand.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ status: 'PENDING' })
                })
            );
        });

        it('should search by brand or model', async () => {
            mockPrisma.deviceDemand.findMany.mockResolvedValue([]);
            mockPrisma.deviceDemand.count.mockResolvedValue(0);

            await DeviceDemandService.list('store-1', { search: 'iPhone' });

            expect(mockPrisma.deviceDemand.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { brand: { contains: 'iPhone', mode: 'insensitive' } },
                            { model: { contains: 'iPhone', mode: 'insensitive' } },
                            { client: { name: { contains: 'iPhone', mode: 'insensitive' } } },
                        ])
                    })
                })
            );
        });

        it('should include client and createdBy data', async () => {
            mockPrisma.deviceDemand.findMany.mockResolvedValue([]);
            mockPrisma.deviceDemand.count.mockResolvedValue(0);

            await DeviceDemandService.list('store-1', {});

            expect(mockPrisma.deviceDemand.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    include: {
                        client: true,
                        createdBy: { select: { id: true, name: true } }
                    }
                })
            );
        });

        it('should order by createdAt desc', async () => {
            mockPrisma.deviceDemand.findMany.mockResolvedValue([]);
            mockPrisma.deviceDemand.count.mockResolvedValue(0);

            await DeviceDemandService.list('store-1', {});

            expect(mockPrisma.deviceDemand.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderBy: { createdAt: 'desc' }
                })
            );
        });

        it('should use default pagination values', async () => {
            mockPrisma.deviceDemand.findMany.mockResolvedValue([]);
            mockPrisma.deviceDemand.count.mockResolvedValue(0);

            await DeviceDemandService.list('store-1', {});

            expect(mockPrisma.deviceDemand.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    skip: 0,
                    take: 20,
                })
            );
        });
    });
});

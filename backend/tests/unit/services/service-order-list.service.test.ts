/**
 * Unit tests for ServiceOrderListService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    serviceOrder: {
        findMany: vi.fn(),
        count: vi.fn(),
        groupBy: vi.fn(),
        aggregate: vi.fn(),
        update: vi.fn(),
    },
    user: {
        findMany: vi.fn(),
    },
    $transaction: vi.fn(),
}));

const mockCacheService = vi.hoisted(() => ({
    buildCacheKey: vi.fn(),
    getCache: vi.fn(),
    setCache: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/services/cache.service.js', () => ({
    cacheService: mockCacheService,
}));

vi.mock('../../../src/modules/service-orders/service-order.service.js', () => ({
    ServiceOrderService: {
        updateStatus: vi.fn(),
    },
}));

import { ServiceOrderListService } from '../../../src/modules/service-orders/service-order-list.service.js';

describe('ServiceOrderListService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockCacheService.buildCacheKey.mockReturnValue('test-cache-key');
        mockCacheService.getCache.mockResolvedValue(null);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('list', () => {
        it('should return cached result for page 1', async () => {
            const cachedResult = { data: [], stats: {}, pagination: { page: 1, limit: 20, total: 0 } };
            mockCacheService.getCache.mockResolvedValue(cachedResult);

            const result = await ServiceOrderListService.list('store-1', { page: 1, limit: 20 });

            expect(result).toEqual(cachedResult);
            expect(mockPrisma.serviceOrder.findMany).not.toHaveBeenCalled();
        });

        it('should apply status filter', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);
            mockPrisma.serviceOrder.groupBy
                .mockResolvedValueOnce([])  // clientStats
                .mockResolvedValue([{ status: 'OPEN', _count: 5 }]);  // statusAgg
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { totalAmount: 0, paidAmount: 0 } });

            await ServiceOrderListService.list('store-1', { page: 1, limit: 20, status: 'OPEN' });

            expect(mockPrisma.serviceOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        status: { in: ['OPEN'] }
                    })
                })
            );
        });

        it('should filter by technicianId', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { totalAmount: 0, paidAmount: 0 } });

            await ServiceOrderListService.list('store-1', { page: 1, limit: 20, technicianId: 'tech-1' });

            expect(mockPrisma.serviceOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        technicianId: 'tech-1'
                    })
                })
            );
        });

        it('should filter by paymentStatus', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { totalAmount: 0, paidAmount: 0 } });

            await ServiceOrderListService.list('store-1', { page: 1, limit: 20, paymentStatus: 'PENDING' });

            expect(mockPrisma.serviceOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        paymentStatus: 'PENDING'
                    })
                })
            );
        });

        it('should search by osNumber', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { totalAmount: 0, paidAmount: 0 } });

            await ServiceOrderListService.list('store-1', { page: 1, limit: 20, search: '123' });

            expect(mockPrisma.serviceOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { osNumber: { equals: 123 } }
                        ])
                    })
                })
            );
        });

        it('should calculate pagination correctly', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([{ id: 'os-1' }]);
            mockPrisma.serviceOrder.count.mockResolvedValue(45);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { totalAmount: 0, paidAmount: 0 } });

            const result = await ServiceOrderListService.list('store-1', { page: 2, limit: 20 });

            expect(result.pagination.totalPages).toBe(3);
            expect(mockPrisma.serviceOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ skip: 20, take: 20 })
            );
        });

        it('should not cache for page > 1', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { totalAmount: 0, paidAmount: 0 } });

            await ServiceOrderListService.list('store-1', { page: 2, limit: 20 });

            expect(mockCacheService.setCache).not.toHaveBeenCalled();
        });
    });

    describe('getOperationalMetrics', () => {
        it('should return cached result if available', async () => {
            const cachedResult = { metrics: { totalActive: 10 }, agenda: [], techCapacity: [] };
            mockCacheService.getCache.mockResolvedValue(cachedResult);

            const result = await ServiceOrderListService.getOperationalMetrics('store-1');

            expect(result).toEqual(cachedResult);
        });

        it('should return metrics with correct structure', async () => {
            mockCacheService.getCache.mockResolvedValue(null);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _count: 5, _sum: { totalAmount: 10000, paidAmount: 5000 } });
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            const result = await ServiceOrderListService.getOperationalMetrics('store-1');

            expect(result).toHaveProperty('metrics');
            expect(result).toHaveProperty('agenda');
            expect(result).toHaveProperty('techCapacity');
        });

        it('should calculate avgLeadTime from delivered orders', async () => {
            mockCacheService.getCache.mockResolvedValue(null);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _count: 5, _sum: { totalAmount: 10000, paidAmount: 5000 } });
            // returned for lead time calculation
            mockPrisma.serviceOrder.findMany
                .mockResolvedValueOnce([])  // osList
                .mockResolvedValueOnce([  // leadTimeQuery
                    { createdAt: new Date('2026-01-01'), completedAt: new Date('2026-01-05') },
                    { createdAt: new Date('2026-01-10'), completedAt: new Date('2026-01-12') },
                ]);
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            const result = await ServiceOrderListService.getOperationalMetrics('store-1');

            expect(result.metrics.avgLeadTime).toBeGreaterThan(0);
        });

        it('should return zero avgLeadTime when no delivered orders', async () => {
            mockCacheService.getCache.mockResolvedValue(null);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _count: 5, _sum: { totalAmount: 10000, paidAmount: 5000 } });
            mockPrisma.serviceOrder.findMany
                .mockResolvedValueOnce([])  // osList
                .mockResolvedValueOnce([]);  // leadTimeQuery - empty
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            const result = await ServiceOrderListService.getOperationalMetrics('store-1');

            expect(result.metrics.avgLeadTime).toBe(0);
        });

        it('should calculate techCapacity with technician stats', async () => {
            mockCacheService.getCache.mockResolvedValue(null);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _count: 5, _sum: { totalAmount: 10000, paidAmount: 5000 } });
            mockPrisma.serviceOrder.findMany
                .mockResolvedValueOnce([])  // osList
                .mockResolvedValueOnce([]);  // leadTimeQuery
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'tech-1', name: 'João' },
                { id: 'tech-2', name: 'Maria' },
            ]);
            mockPrisma.serviceOrder.groupBy
                .mockResolvedValueOnce([{ technicianId: 'tech-1', _count: 3, _sum: { totalAmount: 5000, paidAmount: 2000 } }])  // techStats
                .mockResolvedValueOnce([{ technicianId: 'tech-1', _count: 1 }])  // techDelayed
                .mockResolvedValue([]);  // remaining groupBy calls
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            const result = await ServiceOrderListService.getOperationalMetrics('store-1');

            expect(result.techCapacity).toHaveLength(2);
            expect(result.techCapacity[0].orderCount).toBe(3);
            expect(result.techCapacity[0].revenuePending).toBe(3000); // 5000 - 2000
        });
    });

    describe('updateKanbanStatus', () => {
        it('should call updateStatus with correct parameters', async () => {
            const mockUpdatedOrder = { id: 'so-1', status: 'IN_REPAIR' };
            const { ServiceOrderService } = await import('../../../src/modules/service-orders/service-order.service.js');
            (ServiceOrderService.updateStatus as any).mockResolvedValue(mockUpdatedOrder);

            const result = await ServiceOrderListService.updateKanbanStatus('store-1', 'so-1', 'user-1', 'IN_REPAIR');

            expect(ServiceOrderService.updateStatus).toHaveBeenCalledWith('store-1', 'so-1', 'user-1', { status: 'IN_REPAIR' });
            expect(result.status).toBe('IN_REPAIR');
        });

        it('should update technician before changing status', async () => {
            const mockUpdatedOrder = { id: 'so-1', status: 'IN_REPAIR', technicianId: 'tech-1' };
            const { ServiceOrderService } = await import('../../../src/modules/service-orders/service-order.service.js');
            (ServiceOrderService.updateStatus as any).mockResolvedValue(mockUpdatedOrder);

            await ServiceOrderListService.updateKanbanStatus('store-1', 'so-1', 'user-1', 'IN_REPAIR', 'tech-1');

            expect(mockPrisma.serviceOrder.update).toHaveBeenCalledWith({
                where: { id: 'so-1', storeId: 'store-1' },
                data: { technicianId: 'tech-1' }
            });
        });
    });
});

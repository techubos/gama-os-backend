/**
 * Unit tests for ClientHealthService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    client: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
    },
    serviceOrder: {
        count: vi.fn(),
        aggregate: vi.fn(),
    },
    sale: {
        count: vi.fn(),
        aggregate: vi.fn(),
    },
    quote: {
        count: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { ClientHealthService } from '../../../src/services/client-health.service.js';

describe('ClientHealthService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('calculateScore', () => {
        it('should return score for client with recent activity', async () => {
            const recentDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000); // 5 days ago
            const mockClient = {
                id: 'client-1',
                serviceOrders: [
                    { id: 'os-1', status: 'COMPLETED', totalAmount: 100000, createdAt: recentDate }
                ],
                sales: [
                    { id: 'sale-1', netAmount: 50000, createdAt: recentDate }
                ],
                quotes: [
                    { id: 'quote-1', status: 'APPROVED', createdAt: recentDate }
                ],
                interactions: [
                    { id: 'int-1', type: 'VISIT', createdAt: recentDate }
                ]
            };

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);

            const result = await ClientHealthService.calculateScore('store-1', 'client-1');

            expect(result.score).toBeDefined();
            expect(result.healthStatus).toBeDefined();
            expect(result.lastActivityAt).toBeDefined();
        });

        it('should return score of 0 for new client with no activity', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);

            const result = await ClientHealthService.calculateScore('store-1', 'new-client');

            expect(result.score).toBe(0);
            expect(result.status).toBe('new'); // Note: returns 'status' not 'healthStatus' for null client
        });

        it('should calculate score based on recency', async () => {
            const recentDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000); // 10 days ago
            const mockClient = {
                id: 'client-1',
                serviceOrders: [
                    { id: 'os-1', status: 'COMPLETED', totalAmount: 100000, createdAt: recentDate }
                ],
                sales: [],
                quotes: [],
                interactions: []
            };

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);

            const result = await ClientHealthService.calculateScore('store-1', 'client-1');

            // With 10 days and only 1 OS, score should be less than 100
            expect(result.score).toBeLessThan(100);
            expect(result.lastActivityAt).toEqual(recentDate);
        });

        it('should return low score for old client', async () => {
            const oldDate = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000); // 100 days ago
            const mockClient = {
                id: 'client-1',
                serviceOrders: [
                    { id: 'os-1', status: 'COMPLETED', totalAmount: 100000, createdAt: oldDate }
                ],
                sales: [],
                quotes: [],
                interactions: []
            };

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);

            const result = await ClientHealthService.calculateScore('store-1', 'client-1');

            // Score should be low due to recency (100 days = 0 recency score)
            expect(result.score).toBeLessThan(30);
        });
    });

    describe('updateClientHealth', () => {
        it('should update client with health data', async () => {
            const recentDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
            const mockClient = {
                id: 'client-1',
                serviceOrders: [
                    { id: 'os-1', status: 'COMPLETED', totalAmount: 100000, createdAt: recentDate }
                ],
                sales: [],
                quotes: [],
                interactions: []
            };

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.client.update.mockResolvedValue({ id: 'client-1', healthScore: 70 });

            const result = await ClientHealthService.updateClientHealth('store-1', 'client-1');

            expect(result).toBeDefined();
            expect(mockPrisma.client.update).toHaveBeenCalledWith({
                where: { id: 'client-1', storeId: 'store-1' },
                data: expect.objectContaining({
                    healthScore: expect.any(Number),
                    healthStatus: expect.any(String)
                })
            });
        });
    });

    describe('getAtRiskClients', () => {
        it('should return at-risk clients based on health score', async () => {
            const mockClients = [
                { id: 'client-1', name: 'João', healthScore: 40, inactiveLevel: 'moderate' }
            ];

            mockPrisma.client.findMany.mockResolvedValue(mockClients);
            mockPrisma.serviceOrder.count.mockResolvedValue(5);
            mockPrisma.sale.count.mockResolvedValue(2);
            mockPrisma.quote.count.mockResolvedValue(1);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { totalAmount: 50000 } });
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 25000 } });

            const result = await ClientHealthService.getAtRiskClients('store-1');

            expect(result).toBeDefined();
            expect(mockPrisma.client.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        storeId: 'store-1',
                        isActive: true
                    })
                })
            );
        });
    });

    describe('recalculateAll', () => {
        it('should exist as a function', async () => {
            expect(typeof ClientHealthService.recalculateAll).toBe('function');
        });
    });

    describe('getClientMetrics', () => {
        it('should return client metrics', async () => {
            mockPrisma.serviceOrder.count.mockResolvedValue(10);
            mockPrisma.sale.count.mockResolvedValue(5);
            mockPrisma.quote.count.mockResolvedValue(3);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _sum: { totalAmount: 100000 } });
            mockPrisma.sale.aggregate.mockResolvedValue({ _sum: { netAmount: 50000 } });

            const result = await ClientHealthService.getClientMetrics('client-1', 'store-1');

            expect(result).toBeDefined();
            expect(result.totalOrders).toBe(10);
            expect(result.totalSales).toBe(5);
            expect(result.totalQuotes).toBe(3);
        });
    });
});

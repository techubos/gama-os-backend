/**
 * Unit tests for HealthService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    store: {
        findFirst: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/system/database-health.service.js', () => ({
    DatabaseHealthService: {
        check: vi.fn(),
    },
}));

vi.mock('../../../src/system/api-health.service.js', () => ({
    ApiHealthService: {
        check: vi.fn(),
    },
}));

const mockMetricsService = vi.hoisted(() => ({
    getMetrics: vi.fn(),
    getLoad: vi.fn(),
}));

vi.mock('../../../src/system/metrics.service.js', () => ({
    metricsService: mockMetricsService,
}));

import { HealthService } from '../../../src/system/health.service.js';

describe('HealthService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getSystemHealth', () => {
        it('should return healthy status when all services are ok', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });
            mockMetricsService.getMetrics.mockReturnValue({
                averageResponseTime: 50,
                slowQueriesCount: 2,
                errors: 1,
            });
            mockMetricsService.getLoad.mockReturnValue(0.5);

            const { DatabaseHealthService } = await import('../../../src/system/database-health.service.js');
            DatabaseHealthService.check.mockResolvedValue({
                status: 'ok',
                results: { users: { latency: '10' }, products: { latency: '20' } },
            });

            const { ApiHealthService } = await import('../../../src/system/api-health.service.js');
            ApiHealthService.check.mockResolvedValue({ status: 'ok', latency: 30 });

            const result = await HealthService.getSystemHealth();

            expect(result.status).toBe('healthy');
            expect(result.databaseLatency).toBe(15); // avg of 10 and 20
            expect(result.apiLatencyAverage).toBe(50);
            expect(result.slowQueries).toBe(2);
            expect(result.apiErrors).toBe(1);
            expect(result.uptime).toBeGreaterThan(0);
            expect(result.systemLoad).toBe(0.5);
        });

        it('should return warning status when database is not ok', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });
            mockMetricsService.getMetrics.mockReturnValue({
                averageResponseTime: 50,
                slowQueriesCount: 0,
                errors: 0,
            });
            mockMetricsService.getLoad.mockReturnValue(0.3);

            const { DatabaseHealthService } = await import('../../../src/system/database-health.service.js');
            DatabaseHealthService.check.mockResolvedValue({
                status: 'error',
                results: {},
            });

            const { ApiHealthService } = await import('../../../src/system/api-health.service.js');
            ApiHealthService.check.mockResolvedValue({ status: 'ok' });

            const result = await HealthService.getSystemHealth();

            expect(result.status).toBe('warning');
        });

        it('should return warning status when api is not ok', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });
            mockMetricsService.getMetrics.mockReturnValue({
                averageResponseTime: 50,
                slowQueriesCount: 0,
                errors: 0,
            });
            mockMetricsService.getLoad.mockReturnValue(0.3);

            const { DatabaseHealthService } = await import('../../../src/system/database-health.service.js');
            DatabaseHealthService.check.mockResolvedValue({ status: 'ok', results: {} });

            const { ApiHealthService } = await import('../../../src/system/api-health.service.js');
            ApiHealthService.check.mockResolvedValue({ status: 'error' });

            const result = await HealthService.getSystemHealth();

            expect(result.status).toBe('warning');
        });

        it('should handle empty database results', async () => {
            mockPrisma.store.findFirst.mockResolvedValue(null);
            mockMetricsService.getMetrics.mockReturnValue({
                averageResponseTime: 0,
                slowQueriesCount: 0,
                errors: 0,
            });
            mockMetricsService.getLoad.mockReturnValue(0);

            const { DatabaseHealthService } = await import('../../../src/system/database-health.service.js');
            DatabaseHealthService.check.mockResolvedValue({ status: 'ok', results: {} });

            const { ApiHealthService } = await import('../../../src/system/api-health.service.js');
            ApiHealthService.check.mockResolvedValue({ status: 'ok' });

            const result = await HealthService.getSystemHealth();

            expect(result.databaseLatency).toBe(0);
            expect(result.status).toBe('healthy');
        });

        it('should include timestamp in response', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });
            mockMetricsService.getMetrics.mockReturnValue({
                averageResponseTime: 50,
                slowQueriesCount: 0,
                errors: 0,
            });
            mockMetricsService.getLoad.mockReturnValue(0.1);

            const { DatabaseHealthService } = await import('../../../src/system/database-health.service.js');
            DatabaseHealthService.check.mockResolvedValue({ status: 'ok', results: {} });

            const { ApiHealthService } = await import('../../../src/system/api-health.service.js');
            ApiHealthService.check.mockResolvedValue({ status: 'ok' });

            const result = await HealthService.getSystemHealth();

            expect(result.timestamp).toBeDefined();
            expect(new Date(result.timestamp).toISOString()).toBe(result.timestamp);
        });
    });
});

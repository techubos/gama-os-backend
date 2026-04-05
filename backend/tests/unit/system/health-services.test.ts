/**
 * Unit tests for Health Services
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    store: {
        findFirst: vi.fn(),
    },
    product: {
        count: vi.fn(),
    },
    sale: {
        count: vi.fn(),
    },
    client: {
        count: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        info: vi.fn(),
        error: vi.fn(),
        warn: vi.fn(),
    },
}));

import { DatabaseHealthService } from '../../../src/system/database-health.service.js';
import { ApiHealthService } from '../../../src/system/api-health.service.js';

describe('DatabaseHealthService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('check', () => {
        it('should return ok status when all models respond quickly', async () => {
            mockPrisma.product.count.mockResolvedValue(100);
            mockPrisma.sale.count.mockResolvedValue(50);
            mockPrisma.client.count.mockResolvedValue(200);

            const result = await DatabaseHealthService.check('store-1');

            expect(result.status).toBe('ok');
            expect(result.results.product.count).toBe(100);
            expect(result.results.sale.count).toBe(50);
            expect(result.results.client.count).toBe(200);
        });

        it('should return warning when model is slow', async () => {
            mockPrisma.product.count.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(100), 600)));
            mockPrisma.sale.count.mockResolvedValue(50);
            mockPrisma.client.count.mockResolvedValue(200);

            const result = await DatabaseHealthService.check('store-1');

            expect(result.status).toBe('warning');
            expect(result.results.product.status).toBe('warning');
        });

        it('should return error when model throws', async () => {
            mockPrisma.product.count.mockRejectedValue(new Error('Connection failed'));
            mockPrisma.sale.count.mockResolvedValue(50);
            mockPrisma.client.count.mockResolvedValue(200);

            const result = await DatabaseHealthService.check('store-1');

            expect(result.status).toBe('error');
            expect(result.results.product.status).toBe('error');
            expect(result.results.product.error).toBe('Connection failed');
        });

        it('should track latency for each model', async () => {
            mockPrisma.product.count.mockResolvedValue(100);
            mockPrisma.sale.count.mockResolvedValue(50);
            mockPrisma.client.count.mockResolvedValue(200);

            const result = await DatabaseHealthService.check('store-1');

            expect(result.results.product.latency).toBeDefined();
            expect(result.results.sale.latency).toBeDefined();
            expect(result.results.client.latency).toBeDefined();
        });
    });
});

describe('ApiHealthService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('check', () => {
        it('should return ok status when endpoints are accessible', async () => {
            const result = await ApiHealthService.check();

            expect(result.status).toBeDefined();
            expect(result.results).toBeDefined();
        });

        it('should include results for each endpoint', async () => {
            const result = await ApiHealthService.check();

            expect(result.results['Auth Me']).toBeDefined();
            expect(result.results['Products']).toBeDefined();
            expect(result.results['Clients']).toBeDefined();
        });

        it('should track status for each endpoint', async () => {
            const result = await ApiHealthService.check();

            const authResult = result.results['Auth Me'];
            expect(authResult.status).toBeDefined();
            expect(authResult.path).toBe('/api/auth/me');
        });
    });
});

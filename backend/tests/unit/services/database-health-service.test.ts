/**
 * Unit tests for DatabaseHealthService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    product: { count: vi.fn() },
    sale: { count: vi.fn() },
    client: { count: vi.fn() },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        error: vi.fn(),
        info: vi.fn(),
    },
}));

import { DatabaseHealthService } from '../../../src/system/database-health.service.js';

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
            mockPrisma.client.count.mockResolvedValue(25);

            const result = await DatabaseHealthService.check('store-1');

            expect(result.status).toBe('ok');
            expect(result.results.product.count).toBe(100);
            expect(result.results.sale.count).toBe(50);
            expect(result.results.client.count).toBe(25);
        });

        it('should return error status when a model throws', async () => {
            mockPrisma.product.count.mockRejectedValue(new Error('Connection failed'));
            mockPrisma.sale.count.mockResolvedValue(50);
            mockPrisma.client.count.mockResolvedValue(25);

            const result = await DatabaseHealthService.check('store-1');

            expect(result.status).toBe('error');
            expect(result.results.product.error).toBe('Connection failed');
            expect(result.results.product.status).toBe('error');
        });

        it('should check all three models', async () => {
            mockPrisma.product.count.mockResolvedValue(100);
            mockPrisma.sale.count.mockResolvedValue(50);
            mockPrisma.client.count.mockResolvedValue(25);

            await DatabaseHealthService.check('store-1');

            expect(mockPrisma.product.count).toHaveBeenCalledWith({ where: { storeId: 'store-1' } });
            expect(mockPrisma.sale.count).toHaveBeenCalledWith({ where: { storeId: 'store-1' } });
            expect(mockPrisma.client.count).toHaveBeenCalledWith({ where: { storeId: 'store-1' } });
        });

        it('should include latency in results', async () => {
            mockPrisma.product.count.mockResolvedValue(100);
            mockPrisma.sale.count.mockResolvedValue(50);
            mockPrisma.client.count.mockResolvedValue(25);

            const result = await DatabaseHealthService.check('store-1');

            expect(result.results.product.latency).toBeDefined();
            expect(result.results.sale.latency).toBeDefined();
            expect(result.results.client.latency).toBeDefined();
        });
    });
});

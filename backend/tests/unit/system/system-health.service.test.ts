/**
 * Unit tests for SystemHealthService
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

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        info: vi.fn(),
        error: vi.fn(),
        warn: vi.fn(),
    },
}));

vi.mock('../../../src/system/database-health.service.js', () => ({
    DatabaseHealthService: {
        check: vi.fn().mockResolvedValue({
            status: 'ok',
            results: { product: { count: 100, latency: '10ms', status: 'ok' } }
        }),
    },
}));

vi.mock('../../../src/system/api-health.service.js', () => ({
    ApiHealthService: {
        check: vi.fn().mockResolvedValue({
            status: 'ok',
            results: {}
        }),
    },
}));

vi.mock('../../../src/modules/finances/finance.service.js', () => ({
    FinanceService: {
        listBankAccounts: vi.fn().mockResolvedValue([]),
    },
}));

vi.mock('../../../src/modules/warranty_engine/services/warranty.service.js', () => ({
    WarrantyService: {
        list: vi.fn().mockResolvedValue([]),
    },
}));

vi.mock('../../../src/modules/reports_engine/services/reports.service.js', () => ({
    ReportService: {
        getOverview: vi.fn().mockResolvedValue({}),
    },
}));

import { SystemHealthService } from '../../../src/system/system-health.service.js';
import { DatabaseHealthService } from '../../../src/system/database-health.service.js';
import { ApiHealthService } from '../../../src/system/api-health.service.js';

describe('SystemHealthService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getFullHealth', () => {
        it('should return full health status', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });

            const result = await SystemHealthService.getFullHealth();

            expect(result.status).toBeDefined();
            expect(result.apiHealth).toBeDefined();
            expect(result.databaseHealth).toBeDefined();
            expect(result.moduleHealth).toBeDefined();
            expect(result.timestamp).toBeDefined();
        });

        it('should call database health check', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });

            await SystemHealthService.getFullHealth();

            expect(DatabaseHealthService.check).toHaveBeenCalledWith('store-1');
        });

        it('should call api health check', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });

            await SystemHealthService.getFullHealth();

            expect(ApiHealthService.check).toHaveBeenCalled();
        });

        it('should return ok status when all services are healthy', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });

            const result = await SystemHealthService.getFullHealth();

            expect(result.status).toBe('ok');
        });

        it('should handle store not found', async () => {
            mockPrisma.store.findFirst.mockResolvedValue(null);

            const result = await SystemHealthService.getFullHealth();

            expect(result.status).toBeDefined();
        });

        it('should track module health status', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });

            const result = await SystemHealthService.getFullHealth();

            expect(result.moduleHealth.status).toBeDefined();
            expect(result.moduleHealth.results).toBeDefined();
        });

        it('should check Finance module', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });

            const result = await SystemHealthService.getFullHealth();

            expect(result.moduleHealth.results.Finance).toBeDefined();
        });

        it('should check Warranty module', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });

            const result = await SystemHealthService.getFullHealth();

            expect(result.moduleHealth.results.Warranty).toBeDefined();
        });

        it('should check Report module', async () => {
            mockPrisma.store.findFirst.mockResolvedValue({ id: 'store-1' });

            const result = await SystemHealthService.getFullHealth();

            expect(result.moduleHealth.results.Report).toBeDefined();
        });
    });
});

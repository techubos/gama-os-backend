/**
 * Unit tests for HealthEngine (reports_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../src/modules/reports_engine/engines/sales.engine.js');
vi.mock('../../../src/modules/reports_engine/engines/finances.engine.js');
vi.mock('../../../src/modules/reports_engine/engines/os.engine.js');
vi.mock('../../../src/modules/reports_engine/engines/inventory.engine.js');

import { HealthEngine } from '../../../src/modules/reports_engine/engines/health.engine.js';
import { SalesEngine } from '../../../src/modules/reports_engine/engines/sales.engine.js';
import { FinancesEngine } from '../../../src/modules/reports_engine/engines/finances.engine.js';
import { OSEngine } from '../../../src/modules/reports_engine/engines/os.engine.js';
import { InventoryEngine } from '../../../src/modules/reports_engine/engines/inventory.engine.js';

describe('HealthEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getBusinessHealth', () => {
        it('should return business health report with EXCELENTE status', async () => {
            SalesEngine.getSalesOverview = vi.fn().mockResolvedValue({
                totalRevenue: 100000,
                ticketMedio: 10000,
                totalSales: 10,
                chartData: [],
                growth: 40,
                taxProjection: 6000,
                dailyAverage: 10000
            });

            FinancesEngine.getFinancesOverview = vi.fn().mockResolvedValue({
                totalIn: 100000,
                totalOut: 10000,
                netBalance: 90000,
                growth: 25
            });

            OSEngine.getOSStats = vi.fn().mockResolvedValue({
                total: 20,
                completedCount: 19,
                pending: 1,
                averageTurnaroundHours: 24,
                averageTurnaroundDays: 1,
                avgRevenue: 5000,
                completionRate: 95
            });

            InventoryEngine.getInventoryOverview = vi.fn().mockResolvedValue({
                totalCost: 30000,
                expectedRevenue: 50000,
                lowStockCount: 3,
                outOfStockCount: 1,
                totalProducts: 50,
                estimatedMargin: 60
            });

            const result = await HealthEngine.getBusinessHealth('store-1');

            expect(result.global.status).toBe('EXCELENTE');
            expect(result.global.score).toBeGreaterThan(80);
            expect(result.dimensions.finance.revenue).toBe(100000);
            expect(result.dimensions.ops.score).toBe(95);
            expect(result.dimensions.inventory.stockoutCount).toBe(1);
        });

        it('should return business health report with BOM status', async () => {
            SalesEngine.getSalesOverview = vi.fn().mockResolvedValue({
                totalRevenue: 50000,
                ticketMedio: 5000,
                totalSales: 10,
                chartData: [],
                growth: 10,
                taxProjection: 3000,
                dailyAverage: 5000
            });

            FinancesEngine.getFinancesOverview = vi.fn().mockResolvedValue({
                totalIn: 50000,
                totalOut: 30000,
                netBalance: 20000,
                growth: 5
            });

            OSEngine.getOSStats = vi.fn().mockResolvedValue({
                total: 20,
                completedCount: 12,
                pending: 8,
                averageTurnaroundHours: 72,
                averageTurnaroundDays: 3,
                avgRevenue: 3000,
                completionRate: 60
            });

            InventoryEngine.getInventoryOverview = vi.fn().mockResolvedValue({
                totalCost: 20000,
                expectedRevenue: 30000,
                lowStockCount: 5,
                outOfStockCount: 2,
                totalProducts: 30,
                estimatedMargin: 50
            });

            const result = await HealthEngine.getBusinessHealth('store-1');

            expect(result.global.status).toBe('BOM');
            expect(result.global.score).toBeGreaterThan(50);
            expect(result.global.score).toBeLessThanOrEqual(80);
        });

        it('should return business health report with ATENÇÃO status', async () => {
            SalesEngine.getSalesOverview = vi.fn().mockResolvedValue({
                totalRevenue: 10000,
                ticketMedio: 1000,
                totalSales: 10,
                chartData: [],
                growth: -10,
                taxProjection: 600,
                dailyAverage: 1000
            });

            FinancesEngine.getFinancesOverview = vi.fn().mockResolvedValue({
                totalIn: 10000,
                totalOut: 9000,
                netBalance: 1000,
                growth: -5
            });

            OSEngine.getOSStats = vi.fn().mockResolvedValue({
                total: 20,
                completedCount: 5,
                pending: 15,
                averageTurnaroundHours: 120,
                averageTurnaroundDays: 5,
                avgRevenue: 1000,
                completionRate: 25
            });

            InventoryEngine.getInventoryOverview = vi.fn().mockResolvedValue({
                totalCost: 5000,
                expectedRevenue: 6000,
                lowStockCount: 10,
                outOfStockCount: 5,
                totalProducts: 20,
                estimatedMargin: 16
            });

            const result = await HealthEngine.getBusinessHealth('store-1');

            expect(result.global.status).toBe('ATENÇÃO');
            expect(result.global.score).toBeLessThanOrEqual(50);
        });

        it('should calculate projections correctly', async () => {
            SalesEngine.getSalesOverview = vi.fn().mockResolvedValue({
                totalRevenue: 100000,
                ticketMedio: 10000,
                totalSales: 10,
                chartData: [],
                growth: 20,
                taxProjection: 6000,
                dailyAverage: 10000
            });

            FinancesEngine.getFinancesOverview = vi.fn().mockResolvedValue({
                totalIn: 100000,
                totalOut: 50000,
                netBalance: 50000,
                growth: 15
            });

            OSEngine.getOSStats = vi.fn().mockResolvedValue({
                total: 20,
                completedCount: 18,
                pending: 2,
                averageTurnaroundHours: 48,
                averageTurnaroundDays: 2,
                avgRevenue: 5000,
                completionRate: 90
            });

            InventoryEngine.getInventoryOverview = vi.fn().mockResolvedValue({
                totalCost: 30000,
                expectedRevenue: 50000,
                lowStockCount: 3,
                outOfStockCount: 1,
                totalProducts: 50,
                estimatedMargin: 40
            });

            const result = await HealthEngine.getBusinessHealth('store-1');

            expect(result.projections.expectedRevenue).toBe(120000); // 100000 * (1 + 0.2)
            expect(result.projections.expectedGrowth).toBe(20);
        });
    });
});

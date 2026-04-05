/**
 * Unit tests for TeamEngine (reports_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    user: {
        findMany: vi.fn(),
    },
    sale: {
        groupBy: vi.fn(),
    },
    serviceOrder: {
        groupBy: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { TeamEngine } from '../../../src/modules/reports_engine/engines/team.engine.js';

describe('TeamEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getTeamPerformance', () => {
        it('should return team performance with sales and OS stats', async () => {
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'John', role: 'SELLER' },
                { id: 'user-2', name: 'Jane', role: 'TECHNICIAN' },
            ]);

            mockPrisma.sale.groupBy.mockResolvedValue([
                { sellerId: 'user-1', _sum: { netAmount: 5000000 }, _count: { id: 5 } },
            ]);

            mockPrisma.serviceOrder.groupBy.mockResolvedValue([
                { technicianId: 'user-2', _count: { id: 10 } },
            ]);

            const result = await TeamEngine.getTeamPerformance('store-1', '2026-01-01', '2026-01-31');

            expect(result).toHaveLength(2);

            const john = result.find(u => u.id === 'user-1');
            expect(john?.name).toBe('John');
            expect(john?.revenue).toBe(50000);
            expect(john?.salesCount).toBe(5);
            expect(john?.osCount).toBe(0);

            const jane = result.find(u => u.id === 'user-2');
            expect(jane?.name).toBe('Jane');
            expect(jane?.revenue).toBe(0);
            expect(jane?.salesCount).toBe(0);
            expect(jane?.osCount).toBe(10);
        });

        it('should return empty array when no users', async () => {
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.sale.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);

            const result = await TeamEngine.getTeamPerformance('store-1', '2026-01-01', '2026-01-31');

            expect(result).toHaveLength(0);
        });

        it('should handle users with no sales or OS', async () => {
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'Newbie', role: 'SELLER' },
            ]);

            mockPrisma.sale.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);

            const result = await TeamEngine.getTeamPerformance('store-1', '2026-01-01', '2026-01-31');

            expect(result).toHaveLength(1);
            expect(result[0].revenue).toBe(0);
            expect(result[0].salesCount).toBe(0);
            expect(result[0].osCount).toBe(0);
        });

        it('should handle multiple sellers', async () => {
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'Seller 1', role: 'SELLER' },
                { id: 'user-2', name: 'Seller 2', role: 'SELLER' },
            ]);

            mockPrisma.sale.groupBy.mockResolvedValue([
                { sellerId: 'user-1', _sum: { netAmount: 3000000 }, _count: { id: 3 } },
                { sellerId: 'user-2', _sum: { netAmount: 7000000 }, _count: { id: 7 } },
            ]);

            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);

            const result = await TeamEngine.getTeamPerformance('store-1', '2026-01-01', '2026-01-31');

            expect(result).toHaveLength(2);
            expect(result.find(u => u.id === 'user-1')?.revenue).toBe(30000);
            expect(result.find(u => u.id === 'user-2')?.revenue).toBe(70000);
        });

        it('should use default date range when no dates provided', async () => {
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.sale.groupBy.mockResolvedValue([]);
            mockPrisma.serviceOrder.groupBy.mockResolvedValue([]);

            await TeamEngine.getTeamPerformance('store-1');

            expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { storeId: 'store-1', isActive: true }
                })
            );
        });
    });
});

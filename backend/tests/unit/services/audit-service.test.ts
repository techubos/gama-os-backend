/**
 * Unit tests for AuditService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    auditLog: {
        create: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        aggregate: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        debug: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
    },
}));

import { AuditService } from '../../../src/services/audit-service.js';

describe('AuditService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('log', () => {
        it('should create an audit log entry', async () => {
            mockPrisma.auditLog.create.mockResolvedValue({ id: 'audit-1' });

            await AuditService.log({
                storeId: 'store-1',
                userId: 'user-1',
                action: 'CREATE_ORDER',
                module: 'ORDERS',
                recordId: 'order-1',
                recordType: 'ServiceOrder',
                riskLevel: 'MEDIUM'
            });

            expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
                data: {
                    storeId: 'store-1',
                    userId: 'user-1',
                    action: 'CREATE_ORDER',
                    module: 'ORDERS',
                    recordId: 'order-1',
                    recordType: 'ServiceOrder',
                    previousData: undefined,
                    newData: undefined,
                    ipAddress: undefined,
                    userAgent: undefined,
                    financialImpactCents: undefined,
                    riskLevel: 'MEDIUM',
                    metadata: undefined,
                }
            });
        });

        it('should create audit log with all parameters', async () => {
            mockPrisma.auditLog.create.mockResolvedValue({ id: 'audit-1' });

            await AuditService.log({
                storeId: 'store-1',
                userId: 'user-1',
                action: 'UPDATE_ORDER',
                module: 'ORDERS',
                recordId: 'order-1',
                recordType: 'ServiceOrder',
                previousData: { status: 'OPEN' },
                newData: { status: 'IN_PROGRESS' },
                ipAddress: '192.168.1.1',
                userAgent: 'Mozilla/5.0',
                financialImpactCents: 5000,
                riskLevel: 'HIGH',
                metadata: { reason: 'Customer requested' }
            });

            expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    userId: 'user-1',
                    action: 'UPDATE_ORDER',
                    module: 'ORDERS',
                    recordId: 'order-1',
                    recordType: 'ServiceOrder',
                    previousData: { status: 'OPEN' },
                    newData: { status: 'IN_PROGRESS' },
                    ipAddress: '192.168.1.1',
                    userAgent: 'Mozilla/5.0',
                    financialImpactCents: 5000,
                    riskLevel: 'HIGH',
                    metadata: { reason: 'Customer requested' }
                })
            });
        });

        it('should default riskLevel to LOW when not provided', async () => {
            mockPrisma.auditLog.create.mockResolvedValue({ id: 'audit-1' });

            await AuditService.log({
                storeId: 'store-1',
                userId: 'user-1',
                action: 'VIEW_DASHBOARD',
                module: 'DASHBOARD'
            });

            expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    riskLevel: 'LOW'
                })
            });
        });

        it('should not throw when database fails', async () => {
            mockPrisma.auditLog.create.mockRejectedValue(new Error('Database error'));

            // Should not throw - audit failures are swallowed
            await expect(AuditService.log({
                storeId: 'store-1',
                userId: 'user-1',
                action: 'TEST',
                module: 'TEST'
            })).resolves.toBeUndefined();
        });

        it('should include optional fields as undefined when not provided', async () => {
            mockPrisma.auditLog.create.mockResolvedValue({ id: 'audit-1' });

            await AuditService.log({
                storeId: 'store-1',
                userId: 'user-1',
                action: 'SIMPLE_ACTION',
                module: 'TEST'
            });

            expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    recordId: undefined,
                    recordType: undefined,
                    previousData: undefined,
                    newData: undefined,
                    ipAddress: undefined,
                    userAgent: undefined,
                    financialImpactCents: undefined,
                    metadata: undefined,
                })
            });
        });
    });

    describe('list', () => {
        it('should return paginated logs', async () => {
            const mockLogs = [
                { id: 'log-1', action: 'CREATE', module: 'ORDERS' },
                { id: 'log-2', action: 'UPDATE', module: 'SALES' },
            ];
            mockPrisma.auditLog.findMany.mockResolvedValue(mockLogs);
            mockPrisma.auditLog.count.mockResolvedValue(2);

            const result = await AuditService.list('store-1');

            expect(result.logs).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should filter by userId', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);
            mockPrisma.auditLog.count.mockResolvedValue(0);

            await AuditService.list('store-1', { userId: 'user-1' });

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ userId: 'user-1' })
                })
            );
        });

        it('should filter by module', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);
            mockPrisma.auditLog.count.mockResolvedValue(0);

            await AuditService.list('store-1', { module: 'SALES' });

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ module: 'SALES' })
                })
            );
        });

        it('should filter by action', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);
            mockPrisma.auditLog.count.mockResolvedValue(0);

            await AuditService.list('store-1', { action: 'CREATE' });

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ action: 'CREATE' })
                })
            );
        });

        it('should filter by riskLevel', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);
            mockPrisma.auditLog.count.mockResolvedValue(0);

            await AuditService.list('store-1', { riskLevel: 'HIGH' });

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ riskLevel: 'HIGH' })
                })
            );
        });

        it('should filter by date range', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);
            mockPrisma.auditLog.count.mockResolvedValue(0);

            await AuditService.list('store-1', { startDate: '2026-01-01', endDate: '2026-01-31' });

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        createdAt: expect.objectContaining({ gte: expect.any(Date), lte: expect.any(Date) })
                    })
                })
            );
        });

        it('should use default pagination', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);
            mockPrisma.auditLog.count.mockResolvedValue(0);

            const result = await AuditService.list('store-1');

            expect(result.pagination.page).toBe(1);
            expect(result.pagination.limit).toBe(20);
        });

        it('should use custom pagination', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);
            mockPrisma.auditLog.count.mockResolvedValue(50);

            const result = await AuditService.list('store-1', { page: '3', limit: '10' });

            expect(result.pagination.page).toBe(3);
            expect(result.pagination.limit).toBe(10);
            expect(result.pagination.totalPages).toBe(5);
        });
    });

    describe('getCritical', () => {
        it('should return critical logs', async () => {
            const mockLogs = [
                { id: 'log-1', riskLevel: 'HIGH', action: 'DELETE' },
                { id: 'log-2', riskLevel: 'CRITICAL', action: 'CANCEL' },
            ];
            mockPrisma.auditLog.findMany.mockResolvedValue(mockLogs);

            const result = await AuditService.getCritical('store-1');

            expect(result).toHaveLength(2);
            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        storeId: 'store-1',
                        riskLevel: { in: ['HIGH', 'CRITICAL'] }
                    })
                })
            );
        });

        it('should use custom limit', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);

            await AuditService.getCritical('store-1', 5);

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ take: 5 })
            );
        });

        it('should include user data', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);

            await AuditService.getCritical('store-1');

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    include: expect.objectContaining({
                        user: { select: { id: true, name: true, role: true } }
                    })
                })
            );
        });
    });

    describe('getByUser', () => {
        it('should call list with userId filter', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);
            mockPrisma.auditLog.count.mockResolvedValue(0);

            await AuditService.getByUser('store-1', 'user-1', { page: '2' });

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalled();
        });
    });

    describe('getDashboardStats', () => {
        it('should return dashboard statistics', async () => {
            mockPrisma.auditLog.count
                .mockResolvedValueOnce(5)  // criticalToday
                .mockResolvedValueOnce(2)  // discountsAboveLimit
                .mockResolvedValueOnce(3)  // cancellationsMonth
                .mockResolvedValueOnce(100); // totalActionsMonth
            mockPrisma.auditLog.aggregate
                .mockResolvedValueOnce({ _sum: { financialImpactCents: 50000 } })  // cancellations
                .mockResolvedValueOnce({ _sum: { financialImpactCents: 10000 } })  // discounts
                .mockResolvedValueOnce({ _sum: { financialImpactCents: 30000 } }); // refunds

            const result = await AuditService.getDashboardStats('store-1');

            expect(result.criticalToday).toBe(5);
            expect(result.discountsAboveLimit).toBe(2);
            expect(result.cancellationsMonth).toBe(3);
            expect(result.totalActionsMonth).toBe(100);
            expect(result.cancellationsImpact).toBe(500);
            expect(result.discountsImpact).toBe(100);
            expect(result.refundsImpact).toBe(300);
        });

        it('should handle null financial impacts', async () => {
            mockPrisma.auditLog.count
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(0);
            mockPrisma.auditLog.aggregate
                .mockResolvedValueOnce({ _sum: { financialImpactCents: null } })
                .mockResolvedValueOnce({ _sum: { financialImpactCents: null } })
                .mockResolvedValueOnce({ _sum: { financialImpactCents: null } });

            const result = await AuditService.getDashboardStats('store-1');

            expect(result.cancellationsImpact).toBe(0);
            expect(result.discountsImpact).toBe(0);
            expect(result.refundsImpact).toBe(0);
        });
    });
});

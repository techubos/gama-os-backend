/**
 * Unit tests for EmployeeService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    user: {
        findMany: vi.fn(), count: vi.fn(), findFirst: vi.fn(),
        findUnique: vi.fn(), create: vi.fn(), update: vi.fn(),
    },
    $transaction: vi.fn((cb) => cb(mockPrisma)),
    commissionRule: {
        create: vi.fn(),
        deleteMany: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
        groupBy: vi.fn(),
    },
    commission: {
        findMany: vi.fn(),
        groupBy: vi.fn(),
    },
    auditLog: { findMany: vi.fn() },
    goal: { findMany: vi.fn() },
    sale: { findMany: vi.fn() },
}));

vi.mock('../../../src/config/database.js', () => ({ prisma: mockPrisma }));
vi.mock('bcryptjs', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, default: { hash: vi.fn().mockResolvedValue('hashed_123') } };
});
vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: { log: vi.fn().mockResolvedValue(undefined) }
}));
vi.mock('../../../src/services/cache.service.js', () => ({
    cacheService: {
        buildCacheKey: vi.fn((...args) => args.join(':')),
        getCache: vi.fn().mockResolvedValue(null),
        setCache: vi.fn().mockResolvedValue(undefined),
    }
}));
vi.mock('../../../src/modules/goals/goal.service.js', () => ({
    GoalService: { getStorePerformance: vi.fn().mockResolvedValue({}) }
}));

import { EmployeeService } from '../../../src/modules/employees/employee.service.js';

describe('EmployeeService', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    describe('list', () => {
        it('should return paginated employees', async () => {
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'João', email: 'joao@test.com', role: 'ADMIN', isActive: true },
            ]);
            mockPrisma.user.count.mockResolvedValue(1);

            const result = await EmployeeService.list('store-1', { page: 1, limit: 20 });

            expect(result.employees).toHaveLength(1);
            expect(result.pagination.total).toBe(1);
        });

        it('should limit results to max 100', async () => {
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.user.count.mockResolvedValue(0);

            await EmployeeService.list('store-1', { page: 1, limit: 200 });

            expect(mockPrisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 100 }));
        });
    });

    describe('getById', () => {
        it('should return employee with commission rules', async () => {
            mockPrisma.user.findFirst.mockResolvedValue({
                id: 'user-1', name: 'João', commissionRules: [{ id: 'rule-1' }]
            });

            const result = await EmployeeService.getById('store-1', 'user-1');

            expect(result.commissionRules).toHaveLength(1);
        });

        it('should return null when employee not found', async () => {
            mockPrisma.user.findFirst.mockResolvedValue(null);

            const result = await EmployeeService.getById('store-1', 'nonexistent');

            expect(result).toBeNull();
        });
    });

    describe('create', () => {
        it('should throw ConflictError when email exists', async () => {
            mockPrisma.user.findUnique.mockResolvedValue({ id: 'existing' });

            await expect(EmployeeService.create('store-1', { name: 'João', email: 'joao@test.com', password: '123', role: 'ADMIN' }, 'admin-1'))
                .rejects.toThrow('e-mail');
        });

        it('should throw AppError when password missing', async () => {
            mockPrisma.user.findUnique.mockResolvedValue(null);

            await expect(EmployeeService.create('store-1', { name: 'João', email: 'joao@test.com', role: 'ADMIN' }, 'admin-1'))
                .rejects.toThrow('Senha é obrigatória');
        });

        it('should create employee', async () => {
            mockPrisma.user.findUnique.mockResolvedValue(null);
            mockPrisma.user.create.mockResolvedValue({ id: 'new-user', name: 'João' });

            const result = await EmployeeService.create('store-1', { name: 'João', email: 'joao@test.com', password: 'pass123', role: 'ADMIN' }, 'admin-1');

            expect(result.id).toBe('new-user');
        });

        it('should convert baseSalary to cents', async () => {
            mockPrisma.user.findUnique.mockResolvedValue(null);
            mockPrisma.user.create.mockResolvedValue({ id: 'new-user', baseSalary: 50000 });

            await EmployeeService.create('store-1', { name: 'João', email: 'joao@test.com', password: 'pass123', role: 'ADMIN', baseSalary: 500.50 }, 'admin-1');

            expect(mockPrisma.user.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        baseSalary: 50050
                    })
                })
            );
        });
    });

    describe('update', () => {
        it('should throw NotFoundError when employee not found', async () => {
            mockPrisma.user.findFirst.mockResolvedValue(null);

            await expect(EmployeeService.update('store-1', 'nonexistent', { name: 'Test' }, 'admin-1'))
                .rejects.toThrow('Employee');
        });

        it('should update employee data', async () => {
            mockPrisma.user.findFirst.mockResolvedValue({ id: 'user-1', name: 'João' });
            mockPrisma.user.update.mockResolvedValue({ id: 'user-1', name: 'João Silva' });

            const result = await EmployeeService.update('store-1', 'user-1', { name: 'João Silva' }, 'admin-1');

            expect(result.name).toBe('João Silva');
        });

        it('should hash password when updating with new password', async () => {
            mockPrisma.user.findFirst.mockResolvedValue({ id: 'user-1', name: 'João' });
            mockPrisma.user.update.mockResolvedValue({ id: 'user-1', name: 'João' });

            await EmployeeService.update('store-1', 'user-1', { password: 'newpass123' }, 'admin-1');

            expect(mockPrisma.user.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        passwordHash: 'hashed_123'
                    })
                })
            );
        });

        it('should handle commissionRules update', async () => {
            mockPrisma.user.findFirst.mockResolvedValue({ id: 'user-1', name: 'João', commissionRules: [] });
            mockPrisma.user.update.mockResolvedValue({ id: 'user-1', name: 'João' });
            mockPrisma.commissionRule.deleteMany.mockResolvedValue({ count: 0 });
            mockPrisma.commissionRule.create.mockResolvedValue({ id: 'rule-new' });

            await EmployeeService.update('store-1', 'user-1', {
                commissionRules: [{ module: 'sales', type: 'PERCENTAGE', base: 'sale', value: 10 }]
            }, 'admin-1');

            expect(mockPrisma.commissionRule.deleteMany).toHaveBeenCalled();
            expect(mockPrisma.commissionRule.create).toHaveBeenCalled();
        });
    });

    describe('getCommissionRules', () => {
        it('should return commission rules for store', async () => {
            mockPrisma.commissionRule.findMany.mockResolvedValue([
                { id: 'rule-1', module: 'sales', type: 'PERCENTAGE', value: 10 }
            ]);

            const result = await EmployeeService.getCommissionRules('store-1');

            expect(result).toHaveLength(1);
            expect(mockPrisma.commissionRule.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ storeId: 'store-1', isActive: true })
                })
            );
        });

        it('should filter by employeeId when provided', async () => {
            mockPrisma.commissionRule.findMany.mockResolvedValue([]);

            await EmployeeService.getCommissionRules('store-1', 'user-1');

            expect(mockPrisma.commissionRule.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([{ userId: 'user-1' }])
                    })
                })
            );
        });

        it('should limit to 100 rules', async () => {
            mockPrisma.commissionRule.findMany.mockResolvedValue([]);

            await EmployeeService.getCommissionRules('store-1');

            expect(mockPrisma.commissionRule.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ take: 100 })
            );
        });
    });

    describe('createCommissionRule', () => {
        it('should create commission rule', async () => {
            const mockRule = { id: 'rule-1', module: 'sales', type: 'PERCENTAGE', value: 10, storeId: 'store-1' };
            mockPrisma.commissionRule.create.mockResolvedValue(mockRule);

            const result = await EmployeeService.createCommissionRule('store-1', {
                module: 'sales', type: 'PERCENTAGE', base: 'sale', value: 10, userId: 'user-1'
            }, 'admin-1');

            expect(result.id).toBe('rule-1');
            expect(mockPrisma.commissionRule.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ storeId: 'store-1' })
                })
            );
        });
    });

    describe('updateCommissionRule', () => {
        it('should return undefined when rule not found', async () => {
            mockPrisma.commissionRule.findFirst.mockResolvedValue(null);
            mockPrisma.commissionRule.update.mockRejectedValue(new Error('Record not found'));

            await expect(EmployeeService.updateCommissionRule('store-1', 'nonexistent', { value: 15 }, 'admin-1'))
                .rejects.toThrow('Record not found');
        });

        it('should update commission rule', async () => {
            mockPrisma.commissionRule.findFirst.mockResolvedValue({ id: 'rule-1', value: 10 });
            mockPrisma.commissionRule.update.mockResolvedValue({ id: 'rule-1', value: 15 });

            const result = await EmployeeService.updateCommissionRule('store-1', 'rule-1', { value: 15 }, 'admin-1');

            expect(result.value).toBe(15);
        });
    });

    describe('getCommissions', () => {
        it('should return commissions with stats for employee', async () => {
            const mockCommissions = [
                { id: 'c1', amount: 1000, status: 'PENDING', createdAt: new Date(), sale: { number: 1, netAmount: 10000, client: { name: 'Client A' } } },
                { id: 'c2', amount: 500, status: 'PAID', createdAt: new Date(), sale: { number: 2, netAmount: 5000, client: { name: 'Client B' } } },
            ];
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);

            const result = await EmployeeService.getCommissions('store-1', 'user-1', '2026-01');

            expect(result.stats.pending).toBe(1000);
            expect(result.stats.paid).toBe(500);
            expect(result.history).toHaveLength(2);
        });

        it('should calculate stats correctly with different statuses', async () => {
            const mockCommissions = [
                { id: 'c1', amount: 1000, status: 'PENDING' },
                { id: 'c2', amount: 500, status: 'PAID' },
                { id: 'c3', amount: 300, status: 'CANCELLED' },
                { id: 'c4', amount: 200, status: 'CANCELED' },
            ];
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);

            const result = await EmployeeService.getCommissions('store-1', 'user-1', '2026-01');

            expect(result.stats.pending).toBe(1000);
            expect(result.stats.paid).toBe(500);
            expect(result.stats.cancelled).toBe(500);
        });

        it('should handle empty commissions', async () => {
            mockPrisma.commission.findMany.mockResolvedValue([]);

            const result = await EmployeeService.getCommissions('store-1', 'user-1', '2026-01');

            expect(result.stats.pending).toBe(0);
            expect(result.stats.paid).toBe(0);
            expect(result.history).toHaveLength(0);
        });

        it('should identify bonus type when goalId exists', async () => {
            const mockCommissions = [
                { id: 'c1', amount: 500, status: 'PENDING', goalId: 'goal-1', goal: { type: 'SALES' } },
            ];
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);

            const result = await EmployeeService.getCommissions('store-1', 'user-1', '2026-01');

            expect(result.history[0].type).toBe('BONUS');
        });
    });

    describe('getLogs', () => {
        it('should return audit logs for store', async () => {
            const mockLogs = [
                { id: 'log-1', action: 'CREATE_EMPLOYEE', createdAt: new Date(), user: { name: 'Admin' } }
            ];
            mockPrisma.auditLog.findMany.mockResolvedValue(mockLogs);

            const result = await EmployeeService.getLogs('store-1', 20);

            expect(result).toHaveLength(1);
            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { storeId: 'store-1' },
                    take: 20,
                    orderBy: { createdAt: 'desc' }
                })
            );
        });

        it('should limit results', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);

            await EmployeeService.getLogs('store-1', 50);

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ take: 50 })
            );
        });

        it('should include user name in results', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([
                { id: 'log-1', user: { name: 'Admin' } }
            ]);

            const result = await EmployeeService.getLogs('store-1');

            expect(result[0].user.name).toBe('Admin');
        });
    });

    describe('getClosingData', () => {
        it('should return employees with commission summary', async () => {
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'Employee 1', role: 'TECHNICIAN', baseSalary: 50000 }
            ]);
            mockPrisma.commission.groupBy.mockResolvedValue([
                { userId: 'user-1', status: 'PENDING', goalId: null, _sum: { amount: 10000 } },
                { userId: 'user-1', status: 'PAID', goalId: null, _sum: { amount: 5000 } },
            ]);

            const result = await EmployeeService.getClosingData('store-1', '2026-01');

            expect(result.items).toHaveLength(1);
            expect(result.items[0].pending).toBe(10000);
            expect(result.items[0].paid).toBe(5000);
        });

        it('should separate bonuses from commissions', async () => {
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'Employee 1', role: 'TECHNICIAN', baseSalary: 30000 }
            ]);
            mockPrisma.commission.groupBy.mockResolvedValue([
                { userId: 'user-1', status: 'PENDING', goalId: 'goal-1', _sum: { amount: 20000 } },
            ]);

            const result = await EmployeeService.getClosingData('store-1', '2026-01');

            expect(result.items[0].bonus).toBe(20000);
            expect(result.items[0].pending).toBe(0);
        });

        it('should calculate total correctly', async () => {
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'Employee 1', role: 'ADMIN', baseSalary: 50000 }
            ]);
            mockPrisma.commission.groupBy.mockResolvedValue([]);

            const result = await EmployeeService.getClosingData('store-1', '2026-01');

            expect(result.items[0].total).toBe(50000);
        });

        it('should calculate grand totals', async () => {
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'user-1', name: 'Employee 1', role: 'ADMIN', baseSalary: 50000 },
                { id: 'user-2', name: 'Employee 2', role: 'TECHNICIAN', baseSalary: 40000 }
            ]);
            mockPrisma.commission.groupBy.mockResolvedValue([]);

            const result = await EmployeeService.getClosingData('store-1', '2026-01');

            expect(result.totals.total).toBe(90000);
        });
    });

    describe('getPerformanceAlerts', () => {
        it('should return empty array when no alerts', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.goal.findMany.mockResolvedValue([]);

            const result = await EmployeeService.getPerformanceAlerts('store-1');

            expect(result).toHaveLength(0);
        });

        it('should detect high discount sales', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([
                { id: 'sale-1', number: 100, grossAmount: 10000, discount: 2000, createdAt: new Date(), seller: { name: 'Seller A' } }
            ]);
            mockPrisma.goal.findMany.mockResolvedValue([]);

            const result = await EmployeeService.getPerformanceAlerts('store-1');

            expect(result.some((a: any) => a.type === 'WARNING' && a.title === 'Desconto Elevado')).toBe(true);
        });

        it('should not alert for discounts under 10%', async () => {
            mockPrisma.sale.findMany.mockResolvedValue([
                { id: 'sale-1', number: 100, grossAmount: 10000, discount: 500, createdAt: new Date(), seller: { name: 'Seller A' } }
            ]);
            mockPrisma.goal.findMany.mockResolvedValue([]);

            const result = await EmployeeService.getPerformanceAlerts('store-1');

            expect(result.some((a: any) => a.title === 'Desconto Elevado')).toBe(false);
        });

        it('should use cache when available', async () => {
            const cachedAlerts = [{ type: 'WARNING', title: 'Cached Alert' }];
            const { cacheService } = await import('../../../src/services/cache.service.js');
            (cacheService.getCache as any).mockResolvedValueOnce(cachedAlerts);

            const result = await EmployeeService.getPerformanceAlerts('store-1');

            expect(result).toEqual(cachedAlerts);
        });
    });
});
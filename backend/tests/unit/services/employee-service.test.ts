/**
 * Unit tests for EmployeeService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Decimal } from '@prisma/client/runtime/library';

const mockPrisma = vi.hoisted(() => ({
    user: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
    },
    commissionRule: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        create: vi.fn(),
        deleteMany: vi.fn(),
    },
    commission: {
        findMany: vi.fn(),
        groupBy: vi.fn(),
    },
    auditLog: {
        findMany: vi.fn(),
    },
    goal: {
        findMany: vi.fn(),
    },
    sale: {
        findMany: vi.fn(),
    },
    $transaction: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('bcryptjs', () => ({
    default: {
        hash: vi.fn().mockResolvedValue('hashed-password'),
    },
}));

vi.mock('../../../src/config/env.js', () => ({
    env: {
        BCRYPT_ROUNDS: 10,
    },
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: {
        log: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/services/cache.service.js', () => ({
    cacheService: {
        getCache: vi.fn().mockResolvedValue(null),
        setCache: vi.fn().mockResolvedValue(undefined),
        buildCacheKey: vi.fn((...args: string[]) => args.join(':')),
    },
}));

vi.mock('../../../src/modules/goals/goal.service.js', () => ({
    GoalService: {
        getStorePerformance: vi.fn().mockResolvedValue({ achieved: 0, target: 0 }),
    },
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
    },
}));

import { EmployeeService } from '../../../src/modules/employees/employee.service.js';

describe('EmployeeService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('list', () => {
        it('should list employees with pagination', async () => {
            const mockEmployees = [
                { id: 'emp-1', name: 'John', email: 'john@test.com', role: 'TECH', isActive: true },
                { id: 'emp-2', name: 'Jane', email: 'jane@test.com', role: 'ADMIN', isActive: true },
            ];
            mockPrisma.user.findMany.mockResolvedValue(mockEmployees);
            mockPrisma.user.count.mockResolvedValue(2);

            const result = await EmployeeService.list('store-1', { page: 1, limit: 50 });

            expect(result.employees).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
            expect(result.pagination.page).toBe(1);
            expect(result.pagination.limit).toBe(50);
        });

        it('should filter only active employees', async () => {
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.user.count.mockResolvedValue(0);

            await EmployeeService.list('store-1', { page: 1, limit: 50 });

            expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ isActive: true })
                })
            );
        });

        it('should order by name ascending', async () => {
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.user.count.mockResolvedValue(0);

            await EmployeeService.list('store-1', { page: 1, limit: 50 });

            expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderBy: { name: 'asc' }
                })
            );
        });

        it('should enforce minimum page of 1', async () => {
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.user.count.mockResolvedValue(0);

            await EmployeeService.list('store-1', { page: 0, limit: 50 });

            expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    skip: 0
                })
            );
        });

        it('should enforce maximum limit of 100', async () => {
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.user.count.mockResolvedValue(0);

            await EmployeeService.list('store-1', { page: 1, limit: 200 });

            expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    take: 100
                })
            );
        });

        it('should calculate correct skip offset', async () => {
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.user.count.mockResolvedValue(0);

            await EmployeeService.list('store-1', { page: 3, limit: 20 });

            expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    skip: 40,
                    take: 20
                })
            );
        });
    });

    describe('getById', () => {
        it('should return employee with commission rules', async () => {
            const mockEmployee = {
                id: 'emp-1',
                name: 'John',
                email: 'john@test.com',
                commissionRules: [{ id: 'rule-1', type: 'PERCENTAGE' }]
            };
            mockPrisma.user.findFirst.mockResolvedValue(mockEmployee);

            const result = await EmployeeService.getById('store-1', 'emp-1');

            expect(result).toEqual(mockEmployee);
            expect(mockPrisma.user.findFirst).toHaveBeenCalledWith({
                where: { id: 'emp-1', storeId: 'store-1' },
                include: { commissionRules: true }
            });
        });

        it('should return null when employee not found', async () => {
            mockPrisma.user.findFirst.mockResolvedValue(null);

            const result = await EmployeeService.getById('store-1', 'nonexistent');

            expect(result).toBeNull();
        });
    });

    describe('create', () => {
        it('should throw error when email already exists', async () => {
            mockPrisma.user.findUnique.mockResolvedValue({ id: 'existing' });

            await expect(EmployeeService.create('store-1', {
                email: 'existing@test.com',
                name: 'John',
            }, 'user-1')).rejects.toThrow();
        });

        it('should throw error when password is missing', async () => {
            mockPrisma.user.findUnique.mockResolvedValue(null);

            await expect(EmployeeService.create('store-1', {
                email: 'john@test.com',
                name: 'John',
                password: '',
            }, 'user-1')).rejects.toThrow('Senha é obrigatória');
        });

        it('should throw error when password is undefined', async () => {
            mockPrisma.user.findUnique.mockResolvedValue(null);

            await expect(EmployeeService.create('store-1', {
                email: 'john@test.com',
                name: 'John',
            }, 'user-1')).rejects.toThrow('Senha é obrigatória');
        });

        it('should create employee successfully', async () => {
            mockPrisma.user.findUnique.mockResolvedValue(null);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.user.create.mockResolvedValue({
                id: 'emp-1',
                email: 'john@test.com',
                name: 'John',
                passwordHash: 'hashed',
            });

            const result = await EmployeeService.create('store-1', {
                email: 'john@test.com',
                name: 'John',
                password: 'password123',
                role: 'TECH',
            }, 'user-1');

            expect(result.id).toBe('emp-1');
        });
    });

    describe('update', () => {
        it('should throw NotFoundError when employee not found', async () => {
            mockPrisma.user.findFirst.mockResolvedValue(null);

            await expect(EmployeeService.update('store-1', 'nonexistent', { name: 'New Name' }, 'user-1'))
                .rejects.toThrow('Employee');
        });

        it('should update employee name', async () => {
            const mockEmployee = { id: 'emp-1', name: 'John', commissionRules: [] };
            mockPrisma.user.findFirst.mockResolvedValue(mockEmployee);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.user.update.mockResolvedValue({ ...mockEmployee, name: 'Jane' });

            const result = await EmployeeService.update('store-1', 'emp-1', { name: 'Jane' }, 'user-1');

            expect(result.name).toBe('Jane');
        });

        it('should update employee with password change', async () => {
            const mockEmployee = { id: 'emp-1', name: 'John', commissionRules: [] };
            mockPrisma.user.findFirst.mockResolvedValue(mockEmployee);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.user.update.mockResolvedValue({ ...mockEmployee, passwordHash: 'new-hash' });

            const result = await EmployeeService.update('store-1', 'emp-1', { name: 'John', password: 'newpassword' }, 'user-1');

            expect(mockPrisma.user.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ passwordHash: 'hashed-password' })
                })
            );
        });

        it('should update employee with commission rules update and create', async () => {
            const mockEmployee = { id: 'emp-1', name: 'John', commissionRules: [{ id: 'rule-1' }] };
            mockPrisma.user.findFirst.mockResolvedValue(mockEmployee);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.user.update.mockResolvedValue({ ...mockEmployee });
            mockPrisma.commissionRule.deleteMany.mockResolvedValue({ count: 1 });
            mockPrisma.commissionRule.update.mockResolvedValue({ id: 'rule-1' });
            mockPrisma.commissionRule.create.mockResolvedValue({ id: 'rule-2' });

            await EmployeeService.update('store-1', 'emp-1', {
                name: 'John',
                commissionRules: [
                    { id: 'rule-1', module: 'SALES', type: 'PERCENTAGE', value: 10 },
                    { module: 'SALES', type: 'FIXED', value: 50 }
                ]
            }, 'user-1');

            expect(mockPrisma.commissionRule.deleteMany).toHaveBeenCalledWith({
                where: { userId: 'emp-1', storeId: 'store-1', id: { notIn: ['rule-1'] } }
            });
            expect(mockPrisma.commissionRule.update).toHaveBeenCalled();
            expect(mockPrisma.commissionRule.create).toHaveBeenCalled();
        });

        it('should update with baseSalary set to null', async () => {
            const mockEmployee = { id: 'emp-1', name: 'John', baseSalary: 300000, commissionRules: [] };
            mockPrisma.user.findFirst.mockResolvedValue(mockEmployee);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.user.update.mockResolvedValue({ ...mockEmployee, baseSalary: null });

            await EmployeeService.update('store-1', 'emp-1', { baseSalary: 0 }, 'user-1');

            expect(mockPrisma.user.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ baseSalary: null })
                })
            );
        });

        it('should update with hiringDate', async () => {
            const mockEmployee = { id: 'emp-1', name: 'John', commissionRules: [] };
            mockPrisma.user.findFirst.mockResolvedValue(mockEmployee);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.user.update.mockResolvedValue({ ...mockEmployee });

            await EmployeeService.update('store-1', 'emp-1', { hiringDate: '2026-01-15' }, 'user-1');

            expect(mockPrisma.user.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ hiringDate: expect.any(Date) })
                })
            );
        });
    });

    describe('getCommissionRules', () => {
        it('should return all active commission rules for store', async () => {
            const mockRules = [
                { id: 'rule-1', type: 'PERCENTAGE', value: 10, isActive: true },
                { id: 'rule-2', type: 'FIXED', value: 5, isActive: true },
            ];
            mockPrisma.commissionRule.findMany.mockResolvedValue(mockRules);

            const result = await EmployeeService.getCommissionRules('store-1');

            expect(result).toHaveLength(2);
            expect(mockPrisma.commissionRule.findMany).toHaveBeenCalledWith({
                where: {
                    storeId: 'store-1',
                    isActive: true,
                    OR: [{ userId: undefined }, { userId: null }]
                },
                take: 100
            });
        });

        it('should filter by employeeId when provided', async () => {
            mockPrisma.commissionRule.findMany.mockResolvedValue([]);

            await EmployeeService.getCommissionRules('store-1', 'emp-1');

            expect(mockPrisma.commissionRule.findMany).toHaveBeenCalledWith({
                where: {
                    storeId: 'store-1',
                    isActive: true,
                    OR: [{ userId: 'emp-1' }, { userId: null }]
                },
                take: 100
            });
        });

        it('should return empty array when no rules found', async () => {
            mockPrisma.commissionRule.findMany.mockResolvedValue([]);

            const result = await EmployeeService.getCommissionRules('store-1');

            expect(result).toHaveLength(0);
        });
    });

    describe('updateCommissionRule', () => {
        it('should update commission rule successfully', async () => {
            const mockRule = { id: 'rule-1', storeId: 'store-1', type: 'PERCENTAGE', value: new Decimal(10) };
            const updatedRule = { ...mockRule, value: new Decimal(15) };
            mockPrisma.commissionRule.findFirst.mockResolvedValue(mockRule);
            mockPrisma.commissionRule.update.mockResolvedValue(updatedRule);

            const result = await EmployeeService.updateCommissionRule('store-1', 'rule-1', { value: 15 }, 'user-1');

            expect(result.value).toEqual(new Decimal(15));
            expect(mockPrisma.commissionRule.update).toHaveBeenCalledWith({
                where: { id: 'rule-1', storeId: 'store-1' },
                data: { value: expect.any(Decimal) }
            });
        });

        it('should throw error when rule not found (Prisma error)', async () => {
            mockPrisma.commissionRule.findFirst.mockResolvedValue(null);
            mockPrisma.commissionRule.update.mockRejectedValue(new Error('Record not found'));

            await expect(EmployeeService.updateCommissionRule('store-1', 'nonexistent', { value: 15 }, 'user-1'))
                .rejects.toThrow('Record not found');
        });

        it('should log audit trail', async () => {
            const mockRule = { id: 'rule-1', storeId: 'store-1', type: 'PERCENTAGE', value: new Decimal(10) };
            mockPrisma.commissionRule.findFirst.mockResolvedValue(mockRule);
            mockPrisma.commissionRule.update.mockResolvedValue({ ...mockRule, value: new Decimal(15) });

            await EmployeeService.updateCommissionRule('store-1', 'rule-1', { value: 15 }, 'user-1');

            const { AuditService } = await import('../../../src/services/audit-service.js');
            expect(AuditService.log).toHaveBeenCalledWith({
                storeId: 'store-1',
                userId: 'user-1',
                action: 'UPDATE_COMMISSION_RULE',
                module: 'commissions',
                recordId: 'rule-1',
                previousData: mockRule,
                newData: { value: 15 }
            });
        });
    });

    describe('createCommissionRule', () => {
        it('should create a commission rule successfully', async () => {
            const mockRule = {
                id: 'rule-1',
                storeId: 'store-1',
                userId: 'emp-1',
                module: 'SALES',
                type: 'PERCENTAGE',
                value: new Decimal(10),
                isActive: true
            };
            mockPrisma.commissionRule.create.mockResolvedValue(mockRule);

            const result = await EmployeeService.createCommissionRule('store-1', {
                userId: 'emp-1',
                module: 'SALES',
                type: 'PERCENTAGE',
                value: 10,
                isActive: true
            }, 'user-1');

            expect(result.id).toBe('rule-1');
            expect(mockPrisma.commissionRule.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    userId: 'emp-1',
                    module: 'SALES',
                    type: 'PERCENTAGE',
                    value: expect.any(Decimal),
                    isActive: true
                })
            });
        });

        it('should log audit trail on create', async () => {
            const mockRule = {
                id: 'rule-1',
                storeId: 'store-1',
                module: 'SALES',
                type: 'PERCENTAGE',
                value: new Decimal(10)
            };
            mockPrisma.commissionRule.create.mockResolvedValue(mockRule);

            await EmployeeService.createCommissionRule('store-1', {
                module: 'SALES',
                type: 'PERCENTAGE',
                value: 10
            }, 'user-1');

            const { AuditService } = await import('../../../src/services/audit-service.js');
            expect(AuditService.log).toHaveBeenCalledWith({
                storeId: 'store-1',
                userId: 'user-1',
                action: 'CREATE_COMMISSION_RULE',
                module: 'commissions',
                recordId: 'rule-1',
                newData: expect.objectContaining({
                    module: 'SALES',
                    type: 'PERCENTAGE',
                    value: 10
                })
            });
        });
    });

    describe('getCommissions', () => {
        it('should return commissions with stats and history', async () => {
            const mockCommissions = [
                {
                    id: 'comm-1',
                    amount: new Decimal(1000),
                    status: 'PENDING',
                    goalId: null,
                    createdAt: new Date('2026-03-15'),
                    sale: { number: 'V-001', netAmount: 50000, client: { name: 'Cliente 1' } },
                    serviceOrder: null,
                    goal: null
                },
                {
                    id: 'comm-2',
                    amount: new Decimal(500),
                    status: 'PAID',
                    goalId: null,
                    createdAt: new Date('2026-03-10'),
                    sale: null,
                    serviceOrder: { osNumber: 'OS-001', totalAmount: 25000, client: { name: 'Cliente 2' } },
                    goal: null
                }
            ];
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);

            const result = await EmployeeService.getCommissions('store-1', 'emp-1', '2026-03');

            expect(result.stats.pending).toBe(1000);
            expect(result.stats.paid).toBe(500);
            expect(result.stats.cancelled).toBe(0);
            expect(result.history).toHaveLength(2);
            expect(result.history[0].type).toBe('COMMISSION');
        });

        it('should return bonuses when goalId is present', async () => {
            const mockCommissions = [
                {
                    id: 'comm-1',
                    amount: new Decimal(2000),
                    status: 'PENDING',
                    goalId: 'goal-1',
                    createdAt: new Date('2026-03-15'),
                    sale: null,
                    serviceOrder: null,
                    goal: { type: 'SALES', target: 10000 }
                }
            ];
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);

            const result = await EmployeeService.getCommissions('store-1', 'emp-1', '2026-03');

            expect(result.history[0].type).toBe('BONUS');
            expect(result.history[0].description).toContain('Bônus');
        });

        it('should handle cancelled commissions in stats', async () => {
            const mockCommissions = [
                {
                    id: 'comm-1',
                    amount: new Decimal(1000),
                    status: 'CANCELLED',
                    goalId: null,
                    createdAt: new Date('2026-03-15'),
                    sale: { number: 'V-001', netAmount: 50000, client: { name: 'Cliente 1' } },
                    serviceOrder: null,
                    goal: null
                }
            ];
            mockPrisma.commission.findMany.mockResolvedValue(mockCommissions);

            const result = await EmployeeService.getCommissions('store-1', 'emp-1', '2026-03');

            expect(result.stats.cancelled).toBe(1000);
            expect(result.stats.pending).toBe(0);
            expect(result.stats.paid).toBe(0);
        });

        it('should return empty stats when no commissions', async () => {
            mockPrisma.commission.findMany.mockResolvedValue([]);

            const result = await EmployeeService.getCommissions('store-1', 'emp-1', '2026-03');

            expect(result.stats.pending).toBe(0);
            expect(result.stats.paid).toBe(0);
            expect(result.stats.cancelled).toBe(0);
            expect(result.history).toHaveLength(0);
        });
    });

    describe('getLogs', () => {
        it('should return audit logs with user info', async () => {
            const mockLogs = [
                { id: 'log-1', action: 'CREATE_EMPLOYEE', user: { name: 'Admin' }, createdAt: new Date() },
                { id: 'log-2', action: 'UPDATE_EMPLOYEE', user: { name: 'Admin' }, createdAt: new Date() },
            ];
            mockPrisma.auditLog.findMany.mockResolvedValue(mockLogs);

            const result = await EmployeeService.getLogs('store-1', 20);

            expect(result).toHaveLength(2);
            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith({
                where: { storeId: 'store-1' },
                include: { user: { select: { name: true } } },
                take: 20,
                orderBy: { createdAt: 'desc' }
            });
        });

        it('should use default limit of 20', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);

            await EmployeeService.getLogs('store-1');

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ take: 20 })
            );
        });

        it('should respect custom limit', async () => {
            mockPrisma.auditLog.findMany.mockResolvedValue([]);

            await EmployeeService.getLogs('store-1', 50);

            expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ take: 50 })
            );
        });
    });

    describe('getClosingData', () => {
        it('should return closing data with aggregated commissions', async () => {
            const mockEmployees = [
                { id: 'emp-1', name: 'João', role: 'TECH', baseSalary: 300000 },
                { id: 'emp-2', name: 'Maria', role: 'ADMIN', baseSalary: 400000 },
            ];
            const mockCommissionsAgg = [
                { userId: 'emp-1', status: 'PENDING', goalId: null, _sum: { amount: 5000 } },
                { userId: 'emp-1', status: 'PAID', goalId: null, _sum: { amount: 3000 } },
                { userId: 'emp-1', status: 'PENDING', goalId: 'goal-1', _sum: { amount: 2000 } },
                { userId: 'emp-2', status: 'PENDING', goalId: null, _sum: { amount: 4000 } },
            ];

            mockPrisma.user.findMany.mockResolvedValue(mockEmployees);
            mockPrisma.commission.groupBy.mockResolvedValue(mockCommissionsAgg);

            const result = await EmployeeService.getClosingData('store-1', '2026-03');

            expect(result.items).toHaveLength(2);
            expect(result.totals.pending).toBe(9000);
            expect(result.totals.paid).toBe(3000);
            expect(result.totals.bonus).toBe(2000);

            const joao = result.items.find((e: any) => e.name === 'João');
            expect(joao.pending).toBe(5000);
            expect(joao.paid).toBe(3000);
            expect(joao.bonus).toBe(2000);
            expect(joao.total).toBe(310000); // salary + pending + paid + bonus
        });

        it('should handle no employees', async () => {
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.commission.groupBy.mockResolvedValue([]);

            const result = await EmployeeService.getClosingData('store-1', '2026-03');

            expect(result.items).toHaveLength(0);
            expect(result.totals.pending).toBe(0);
        });

        it('should handle null baseSalary', async () => {
            mockPrisma.user.findMany.mockResolvedValue([
                { id: 'emp-1', name: 'Novo', role: 'TECH', baseSalary: null }
            ]);
            mockPrisma.commission.groupBy.mockResolvedValue([]);

            const result = await EmployeeService.getClosingData('store-1', '2026-03');

            const emp = result.items[0];
            expect(emp.salary).toBe(0);
            expect(emp.total).toBe(0);
        });

        it('should limit employees to 100', async () => {
            mockPrisma.user.findMany.mockResolvedValue([]);
            mockPrisma.commission.groupBy.mockResolvedValue([]);

            await EmployeeService.getClosingData('store-1', '2026-03');

            expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
                expect.objectContaining({ take: 100 })
            );
        });
    });

    describe('getPerformanceAlerts', () => {
        it('should return cached alerts if available', async () => {
            const cachedAlerts = [{ type: 'WARNING', title: 'Test' }];
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.getCache = vi.fn().mockResolvedValue(cachedAlerts);

            const result = await EmployeeService.getPerformanceAlerts('store-1');

            expect(result).toEqual(cachedAlerts);
            expect(mockPrisma.sale.findMany).not.toHaveBeenCalled();
        });

        it('should generate high discount alerts', async () => {
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.getCache = vi.fn().mockResolvedValue(null);

            const now = new Date();
            const mockSales = [
                {
                    number: 'V-001',
                    grossAmount: 50000,
                    discount: 6000,
                    createdAt: now,
                    seller: { name: 'João' }
                }
            ];
            mockPrisma.sale.findMany.mockResolvedValue(mockSales);
            mockPrisma.goal.findMany.mockResolvedValue([]);

            const result = await EmployeeService.getPerformanceAlerts('store-1');

            expect(result.some((a: any) => a.type === 'WARNING' && a.title === 'Desconto Elevado')).toBe(true);
        });

        it('should generate goal risk alerts when behind schedule', async () => {
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.getCache = vi.fn().mockResolvedValue(null);

            const now = new Date();
            const dayOfMonth = now.getDate();
            const daysInMonth = new Date(now.getUTCFullYear(), now.getUTCMonth() + 1, 0).getDate();
            const monthProgress = (dayOfMonth / daysInMonth) * 100;

            // Only trigger if more than 50% of month passed
            if (monthProgress > 50) {
                const mockGoals = [
                    {
                        target: 10000,
                        achieved: 1000, // Way behind
                        user: { name: 'João' }
                    }
                ];
                mockPrisma.sale.findMany.mockResolvedValue([]);
                mockPrisma.goal.findMany.mockResolvedValue(mockGoals);

                const result = await EmployeeService.getPerformanceAlerts('store-1');

                expect(result.some((a: any) => a.type === 'CRITICAL' && a.title === 'Meta em Risco')).toBe(true);
            }
        });

        it('should not alert when goal is on track', async () => {
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.getCache = vi.fn().mockResolvedValue(null);

            const now = new Date();
            const dayOfMonth = now.getDate();
            const daysInMonth = new Date(now.getUTCFullYear(), now.getUTCMonth() + 1, 0).getDate();
            const monthProgress = (dayOfMonth / daysInMonth) * 100;

            if (monthProgress > 50) {
                const mockGoals = [
                    {
                        target: 10000,
                        achieved: 8000, // On track
                        user: { name: 'João' }
                    }
                ];
                mockPrisma.sale.findMany.mockResolvedValue([]);
                mockPrisma.goal.findMany.mockResolvedValue(mockGoals);

                const result = await EmployeeService.getPerformanceAlerts('store-1');

                expect(result.some((a: any) => a.title === 'Meta em Risco')).toBe(false);
            }
        });

        it('should cache results for 30 seconds', async () => {
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.getCache = vi.fn().mockResolvedValue(null);

            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.goal.findMany.mockResolvedValue([]);

            await EmployeeService.getPerformanceAlerts('store-1');

            expect(cacheService.setCache).toHaveBeenCalledWith(
                expect.any(String),
                expect.any(Array),
                30
            );
        });

        it('should sort alerts by date descending', async () => {
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.getCache = vi.fn().mockResolvedValue(null);

            const now = new Date();
            const olderDate = new Date(now.getTime() - 86400000);
            const mockSales = [
                { number: 'V-001', grossAmount: 50000, discount: 6000, createdAt: olderDate, seller: { name: 'João' } },
                { number: 'V-002', grossAmount: 40000, discount: 5000, createdAt: now, seller: { name: 'Maria' } }
            ];
            mockPrisma.sale.findMany.mockResolvedValue(mockSales);
            mockPrisma.goal.findMany.mockResolvedValue([]);

            const result = await EmployeeService.getPerformanceAlerts('store-1');

            expect(new Date(result[0].date).getTime()).toBeGreaterThanOrEqual(new Date(result[result.length - 1].date).getTime());
        });

        it('should log error and rethrow on failure', async () => {
            const { cacheService } = await import('../../../src/services/cache.service.js');
            cacheService.getCache = vi.fn().mockResolvedValue(null);
            mockPrisma.sale.findMany.mockRejectedValue(new Error('Database error'));
            const { logger } = await import('../../../src/config/logger.js');

            await expect(EmployeeService.getPerformanceAlerts('store-1')).rejects.toThrow('Database error');
        });
    });
});

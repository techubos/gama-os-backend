import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { AuditService } from '../../services/audit-service.js';
import { AppError, NotFoundError, ConflictError } from '../../utils/errors.js';
import { CreateEmployeeInput, UpdateEmployeeInput, CommissionRuleInput } from './employee.schemas.js';
import { env } from '../../config/env.js';
import { Decimal } from '@prisma/client/runtime/library';
import { cacheService } from '../../services/cache.service.js';

export interface Employee {
    id: string;
    name: string;
    email: string;
    role: string;
    isActive: boolean;
    createdAt: Date;
}

export class EmployeeService {
    static async list(storeId: string, options: { page?: number; limit?: number } = {}) {
        const page = Math.max(1, options.page || 1);
        const limit = Math.min(100, Math.max(1, options.limit || 50));
        const skip = (page - 1) * limit;

        const [employees, total] = await Promise.all([
            prisma.user.findMany({
                where: { storeId, isActive: true },
                select: {
                    id: true,
                    name: true,
                    email: true,
                    role: true,
                    isActive: true,
                    createdAt: true,
                },
                orderBy: { name: 'asc' },
                skip,
                take: limit,
            }),
            prisma.user.count({ where: { storeId, isActive: true } }),
        ]);

        return {
            employees,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
    }

    static async getById(storeId: string, id: string) {
        return await prisma.user.findFirst({
            where: { id, storeId },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                permissions: true,
                cpf: true,
                phone: true,
                hiringDate: true,
                photo: true,
                baseSalary: true,
                isActive: true,
                maxDiscount: true,
                commissionRules: true,
                createdAt: true,
                updatedAt: true,
            }
        });
    }

    static async create(storeId: string, input: CreateEmployeeInput, userId: string) {
        if (!input.password) {
            throw new AppError('Senha é obrigatória para novos colaboradores', 400);
        }

        const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS || 10);
        const { password, commissionRules, ...userData } = input;

        // ✅ ATOMIC: Verificar e-mail e criar dentro da mesma transação
        // SECURITY: storeId é extraído do JWT (não de input do usuário) — defesa em profundidade
        const employee = await prisma.$transaction(async (tx: typeof prisma) => {
            // Verificar duplicata por e-mail dentro da loja
            const existing = await tx.user.findUnique({
                where: {
                    email_storeId: {
                        email: input.email,
                        storeId,
                    },
                },
            });

            if (existing) {
                throw new ConflictError('Já existe um colaborador com este e-mail nesta loja');
            }

            const user = await tx.user.create({
                data: {
                    ...userData,
                    passwordHash,
                    role: 'SELLER', // SECURITY: Always default to SELLER — never from client payload
                    permissions: [], // SECURITY: No permissions by default — admin assigns later
                    isActive: true,
                    store: { connect: { id: storeId } },
                    baseSalary: userData.baseSalary !== undefined && userData.baseSalary !== null
                        ? Math.round(Number(userData.baseSalary) * 100)
                        : undefined,
                    hiringDate: userData.hiringDate ? new Date(userData.hiringDate) : undefined,
                } as any,
            });

            if (commissionRules && commissionRules.length > 0) {
                await Promise.all(
                    commissionRules.map((rule) =>
                        tx.commissionRule.create({
                            data: {
                                storeId,
                                userId: user.id,
                                module: rule.module,
                                type: rule.type,
                                base: rule.base,
                                value: rule.type === 'FIXED' ? new Prisma.Decimal(Number(rule.value) * 100) : new Prisma.Decimal(rule.value),
                                isActive: rule.isActive ?? true,
                            },
                        })
                    )
                );
            }

            return user;
        });

        await AuditService.log({
            storeId,
            userId,
            action: 'CREATE_EMPLOYEE',
            module: 'employees',
            recordId: employee.id,
            newData: input,
        });

        return employee;
    }

    static async update(storeId: string, id: string, input: UpdateEmployeeInput, operatorId: string) {
        const employee = await prisma.$transaction(async (tx: typeof prisma) => {
            // SECURITY: Move read inside transaction to prevent TOCTOU race
            const previousData = await tx.user.findFirst({
                where: { id, storeId },
                include: { commissionRules: true },
            });
            if (!previousData) throw new NotFoundError('Employee');

            const { password, commissionRules, ...userData } = input;
            const updateData: Prisma.UserUpdateInput = { ...userData };

            // Force role/permissions to remain unchanged - prevent privilege escalation
            delete (updateData as any).role;
            delete (updateData as any).permissions;

            if (password) {
                updateData.passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS || 10);
            }

            // CRÍTICO: baseSalary = 0 é válido mas é falsy — usar check explícito
            if (userData.baseSalary !== undefined && userData.baseSalary !== null) {
                updateData.baseSalary = Math.round(Number(userData.baseSalary) * 100);
            } else if (userData.baseSalary === null) {
                updateData.baseSalary = null;
            }

            if (userData.hiringDate) {
                updateData.hiringDate = new Date(userData.hiringDate);
            }

            const user = await tx.user.update({
                where: { id, storeId },
                data: updateData,
            });

            if (commissionRules !== undefined) {
                const rulesToKeep = (commissionRules as CommissionRuleInput[])
                    .filter((r) => r.id)
                    .map((r) => r.id);

                await tx.commissionRule.deleteMany({
                    where: {
                        userId: id,
                        storeId,
                        id: { notIn: rulesToKeep },
                    },
                });

                // PERFORMANCE FIX: Batch update/create rules in parallel instead of sequential loop
                const updateRules = (commissionRules as CommissionRuleInput[])
                    .filter(r => r.id)
                    .map(rule => tx.commissionRule.update({
                        where: { id: rule.id, storeId },
                        data: {
                            module: rule.module,
                            type: rule.type,
                            base: rule.base,
                            value: rule.type === 'FIXED' ? new Prisma.Decimal(Number(rule.value) * 100) : new Prisma.Decimal(rule.value),
                            isActive: rule.isActive ?? true,
                        },
                    }));
                const createRules = (commissionRules as CommissionRuleInput[])
                    .filter(r => !r.id)
                    .map(rule => tx.commissionRule.create({
                        data: {
                            storeId,
                            userId: id,
                            module: rule.module,
                            type: rule.type,
                            base: rule.base,
                            value: rule.type === 'FIXED' ? new Prisma.Decimal(Number(rule.value) * 100) : new Prisma.Decimal(rule.value),
                            isActive: rule.isActive ?? true,
                        },
                    }));
                await Promise.all([...updateRules, ...createRules]);
            }

            return { user, previousData };
        });

        // Audit log after transaction commits
        await AuditService.log({
            storeId,
            userId: operatorId,
            action: 'UPDATE_EMPLOYEE',
            module: 'employees',
            recordId: id,
            previousData: employee.previousData,
            newData: input,
        });

        return employee.user;
    }

    static async getCommissionRules(storeId: string, employeeId?: string | null) {
        const where: Prisma.CommissionRuleWhereInput = {
            storeId,
            isActive: true,
        };
        if (employeeId) {
            where.OR = [
                { userId: employeeId },
                { userId: null }
            ];
        }
        return prisma.commissionRule.findMany({
            where,
            take: 100,
        });
    }

    static async updateCommissionRule(storeId: string, ruleId: string, data: CommissionRuleInput, operatorId: string) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Read inside transaction to prevent TOCTOU race
            const previousData = await tx.commissionRule.findFirst({ where: { id: ruleId, storeId } });
            if (!previousData) throw new NotFoundError('CommissionRule');

            const rule = await tx.commissionRule.update({
                where: { id: ruleId, storeId },
                data: {
                    module: data.module,
                    type: data.type,
                    base: data.base,
                    value: data.value !== undefined ? new Decimal(data.value) : undefined,
                    isActive: data.isActive,
                }
            });

            await AuditService.log({
                storeId,
                userId: operatorId,
                action: 'UPDATE_COMMISSION_RULE',
                module: 'commissions',
                recordId: ruleId,
                previousData,
                newData: data
            });

            return rule;
        });
    }

    static async createCommissionRule(storeId: string, data: CommissionRuleInput, operatorId: string) {
        const rule = await prisma.commissionRule.create({
            data: {
                storeId,
                module: data.module,
                type: data.type,
                base: data.base,
                value: new Decimal(data.value),
                isActive: data.isActive ?? true,
            }
        });

        await AuditService.log({
            storeId,
            userId: operatorId,
            action: 'CREATE_COMMISSION_RULE',
            module: 'commissions',
            recordId: rule.id,
            newData: data
        });

        return rule;
    }

    static async getCommissions(storeId: string, employeeId: string, month: string) {
        const [year, mon] = month.split('-').map(Number);
        const startOfMonth = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0, 0));
        const endOfMonth = new Date(Date.UTC(year, mon, 0, 23, 59, 59, 999));

        const { GoalService } = await import('../goals/goal.service.js');

        const [history, metaProgress] = await Promise.all([
            prisma.commission.findMany({
                where: {
                    storeId,
                    userId: employeeId,
                    createdAt: { gte: startOfMonth, lte: endOfMonth }
                },
                include: {
                    sale: { select: { number: true, netAmount: true, client: { select: { name: true } } } },
                    serviceOrder: { select: { osNumber: true, totalAmount: true, client: { select: { name: true } } } },
                    goal: { select: { type: true, target: true } }
                },
                take: 500,
                orderBy: { createdAt: 'desc' }
            }),
            // Buscar progresso de meta atual para projeção de bônus
            GoalService.getStorePerformance(storeId, month) // Usando o motor unificado
        ]);

        const stats = {
            pending: history.filter((c: any) => c.status === 'PENDING').reduce((acc: number, c: any) => acc + (Number(c.amount) || 0), 0),
            paid: history.filter((c: any) => c.status === 'PAID').reduce((acc: number, c: any) => acc + (Number(c.amount) || 0), 0),
            cancelled: history.filter((c: any) => c.status === 'CANCELLED' || c.status === 'CANCELED').reduce((acc: number, c: any) => acc + (Number(c.amount) || 0), 0)
        };

        // Formatar extrato amigável
        const statement = history.map((c: any) => ({
            id: c.id,
            date: c.createdAt,
            amount: c.amount,
            status: c.status,
            type: c.goalId ? 'BONUS' : 'COMMISSION',
            description: c.goalId 
                ? `Bônus: ${c.goal?.type || 'Meta'}` 
                : (c.sale ? `Venda #${c.sale.number}` : (c.serviceOrder ? `OS #${c.serviceOrder.osNumber}` : 'Outros')),
            client: c.sale?.client?.name || c.serviceOrder?.client?.name || '-',
            baseAmount: c.sale?.netAmount || c.serviceOrder?.totalAmount || 0
        }));

        return { stats, history: statement, metaProgress };
    }

    static async getLogs(
        storeId: string,
        options: {
            page?: number;
            limit?: number;
            action?: string;
            startDate?: string;
            endDate?: string;
        } = {}
    ) {
        const page = Math.max(1, options.page || 1);
        const limit = Math.min(100, Math.max(1, options.limit || 50));
        const skip = (page - 1) * limit;

        const where: Prisma.AuditLogWhereInput = { storeId };

        if (options.action) {
            where.action = { contains: options.action, mode: 'insensitive' };
        }

        if (options.startDate || options.endDate) {
            where.createdAt = {};
            if (options.startDate) where.createdAt.gte = new Date(options.startDate);
            if (options.endDate) where.createdAt.lte = new Date(options.endDate);
        }

        const [logs, total] = await Promise.all([
            prisma.auditLog.findMany({
                where,
                include: {
                    user: { select: { name: true } }
                },
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' }
            }),
            prisma.auditLog.count({ where }),
        ]);

        return {
            logs,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
    }

    static async getClosingData(storeId: string, month: string) {
        const [year, mon] = month.split('-').map(Number);
        const startOfMonth = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0, 0));
        const endOfMonth = new Date(Date.UTC(year, mon, 0, 23, 59, 59, 999));

        const employees = await prisma.user.findMany({
            where: { storeId, isActive: true },
            take: 100,
            select: {
                id: true,
                name: true,
                role: true,
                baseSalary: true
            }
        });

        // Agregação detalhada para separar Comissões de Bônus
        const commissionsAgg = await prisma.commission.groupBy({
            by: ['userId', 'status', 'goalId' as any], // Cast para contornar tipagem se necessário, mas goalId existe
            where: {
                storeId,
                createdAt: {
                    gte: startOfMonth,
                    lte: endOfMonth
                }
            },
            _sum: { amount: true }
        });

        const data = employees.map((emp: any) => {
            // Comissões normais (sem goalId)
            const pending = commissionsAgg
                .filter((c: any) => c.userId === emp.id && c.status === 'PENDING' && !c.goalId)
                .reduce((acc: number, c: any) => acc + Number(c._sum.amount || 0), 0);

            const paid = commissionsAgg
                .filter((c: any) => c.userId === emp.id && c.status === 'PAID' && !c.goalId)
                .reduce((acc: number, c: any) => acc + Number(c._sum.amount || 0), 0);

            // Bônus reais (com goalId) - Independente de status (geralmente PENDING no fechamento)
            const bonus = commissionsAgg
                .filter((c: any) => c.userId === emp.id && !!c.goalId)
                .reduce((acc: number, c: any) => acc + Number(c._sum.amount || 0), 0);

            const salary = Number(emp.baseSalary || 0);
            const discounts = 0;
            const total = salary + pending + paid + bonus - discounts;

            return {
                id: emp.id,
                name: emp.name,
                role: emp.role,
                salary,
                pending,
                paid,
                bonus,
                discounts,
                total
            };
        });

        const grandTotals = data.reduce((acc: any, curr: any) => ({
            pending: acc.pending + curr.pending,
            paid: acc.paid + curr.paid,
            bonus: (acc.bonus || 0) + curr.bonus,
            total: acc.total + curr.total
        }), { pending: 0, paid: 0, bonus: 0, total: 0 });

        return { items: data, totals: grandTotals };
    }

    static async getPerformanceAlerts(storeId: string) {
        try {
            const cacheKey = cacheService.buildCacheKey('employee-alerts', storeId);
            const cached: any = await cacheService.getCache(cacheKey);
            if (cached) return cached;

            const alerts: any[] = [];
            const now = new Date();
            const weekAgo = new Date();
            weekAgo.setDate(weekAgo.getDate() - 7);

            const highDiscountSales = await prisma.sale.findMany({
                where: {
                    storeId,
                    createdAt: { gte: weekAgo, lte: now },
                    discount: { gt: 0 }
                },
                select: {
                    number: true,
                    grossAmount: true,
                    discount: true,
                    createdAt: true,
                    seller: { select: { name: true } }
                },
                take: 50,
                orderBy: { createdAt: 'desc' }
            });

            highDiscountSales.forEach((sale: any) => {
                const gross = Number(sale.grossAmount);
                const disc = Number(sale.discount);
                const discountPct = gross > 0 ? (disc / gross) * 100 : 0;

                if (discountPct > 10) {
                    alerts.push({
                        type: 'WARNING',
                        title: 'Desconto Elevado',
                        description: `${sale.seller?.name || 'Consultor'} concedeu ${discountPct.toFixed(1)}% de desconto na venda #${sale.number}`,
                        date: sale.createdAt
                    });
                }
            });

            const endOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
            const monthProgress = (now.getDate() / endOfMonth.getDate()) * 100;

            const goals = await prisma.goal.findMany({
                where: { storeId, isActive: true, startDate: { lte: now }, endDate: { gte: now } },
                take: 100,
                select: {
                    target: true,
                    achieved: true,
                    user: { select: { name: true } }
                }
            });

            for (const goal of goals) {
                const target = Number(goal.target);
                const achieved = Number(goal.achieved);

                if (target > 0) {
                    const achievedPct = (achieved / target) * 100;
                    if (monthProgress > 50 && achievedPct < (monthProgress * 0.7)) {
                        alerts.push({
                            type: 'CRITICAL',
                            title: 'Meta em Risco',
                            description: `Meta de ${goal.user?.name || 'Loja'} está em ${achievedPct.toFixed(1)}% com ${monthProgress.toFixed(0)}% do mês decorrido.`,
                            date: now
                        });
                    }
                }
            }

            const result = alerts.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            await cacheService.setCache(cacheKey, result, 30);
            return result;
        } catch (error) {
            logger.error('Error in getPerformanceAlerts forensic scan', { storeId, error });
            throw error;
        }
    }
}

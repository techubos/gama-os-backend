import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../config/database.js';
import { logger } from '../config/logger.js';
import { RiskLevel } from '@prisma/client';

interface AuditLogParams {
    storeId: string;
    userId: string;
    action: string;
    module: string;
    recordId?: string;
    recordType?: string;
    previousData?: unknown;
    newData?: unknown;
    ipAddress?: string;
    userAgent?: string;
    financialImpactCents?: number; // Padrão único em centavos
    riskLevel?: RiskLevel;
    metadata?: unknown;
}

/**
 * Serviço de Auditoria — Append-only.
 * NUNCA deletar logs. NUNCA atualizar logs.
 * Cada ação relevante do sistema gera um registro aqui.
 */
export class AuditService {
    static async log(params: AuditLogParams): Promise<void> {
        try {
            await prisma.auditLog.create({
                data: {
                    storeId: params.storeId,
                    userId: params.userId,
                    action: params.action,
                    module: params.module,
                    recordId: params.recordId,
                    recordType: params.recordType,
                    previousData: params.previousData as object | undefined,
                    newData: params.newData as object | undefined,
                    ipAddress: params.ipAddress,
                    userAgent: params.userAgent,
                    financialImpactCents: params.financialImpactCents,
                    riskLevel: params.riskLevel || 'LOW',
                    metadata: params.metadata as object | undefined,
                },
            });

            logger.debug('Audit log created', {
                action: params.action,
                module: params.module,
                userId: params.userId,
                storeId: params.storeId,
            });
        } catch (error) {
            // Audit log NUNCA pode derrubar a operação principal
            // Logamos o erro mas não jogamos para cima
            logger.error('Failed to create audit log', {
                error: error instanceof Error ? error.message : 'Unknown error',
                params: {
                    action: params.action,
                    module: params.module,
                    userId: params.userId,
                },
            });
        }
    }

    static async list(storeId: string, filters: any = {}) {
        const page = Number(filters.page) || 1;
        const limit = Number(filters.limit) || 20;
        const offset = (page - 1) * limit;

        const where: any = { storeId };

        if (filters.userId) where.userId = filters.userId;
        if (filters.module) where.module = filters.module;
        if (filters.action) where.action = filters.action;
        if (filters.riskLevel) where.riskLevel = filters.riskLevel;

        if (filters.startDate || filters.endDate) {
            where.createdAt = {};
            if (filters.startDate) where.createdAt.gte = new Date(filters.startDate);
            if (filters.endDate) where.createdAt.lte = new Date(filters.endDate);
        }

        const [logs, total] = await Promise.all([
            prisma.auditLog.findMany({
                where: { ...where, storeId },
                skip: offset,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    user: { select: { id: true, name: true, role: true } }
                }
            }),
            prisma.auditLog.count({ where })
        ]);

        return {
            logs,
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        };
    }

    static async getCritical(storeId: string, limit = 10) {
        return prisma.auditLog.findMany({
            where: {
                storeId,
                riskLevel: { in: ['HIGH', 'CRITICAL'] }
            },
            take: Number(limit),
            orderBy: { createdAt: 'desc' },
            include: {
                user: { select: { id: true, name: true, role: true } }
            }
        });
    }

    static async getByUser(storeId: string, userId: string, filters: any = {}) {
        return this.list(storeId, { ...filters, userId });
    }

    static async getDashboardStats(storeId: string) {
        const now = new Date();
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

        const [criticalToday, discountsAboveLimit, cancellationsMonth, totalActionsMonth] = await Promise.all([
            // Ações críticas hoje
            prisma.auditLog.count({
                where: {
                    storeId,
                    riskLevel: { in: ['HIGH', 'CRITICAL'] },
                    createdAt: { gte: startOfDay }
                }
            }),
            // Descontos acima do limite (Exemplo: ações que contenham 'DESCONTO' e risco alto)
            prisma.auditLog.count({
                where: {
                    storeId,
                    action: { contains: 'DESCONTO', mode: 'insensitive' },
                    riskLevel: { in: ['HIGH', 'CRITICAL'] },
                    createdAt: { gte: startOfDay }
                }
            }),
            // Cancelamentos no mês
            prisma.auditLog.count({
                where: {
                    storeId,
                    action: { contains: 'CANCEL', mode: 'insensitive' },
                    createdAt: { gte: startOfMonth }
                }
            }),
            // Total de ações no mês
            prisma.auditLog.count({
                where: {
                    storeId,
                    createdAt: { gte: startOfMonth }
                }
            })
        ]);

        // Impacto financeiro de cancelamentos no mês (Usando o novo padrão de centavos)
        const cancellationsImpact = await prisma.auditLog.aggregate({
            _sum: { financialImpactCents: true },
            where: {
                storeId,
                action: { contains: 'CANCEL', mode: 'insensitive' },
                createdAt: { gte: startOfMonth }
            }
        });

        // Impacto financeiro de descontos no mês (Usando o novo padrão de centavos)
        const discountsImpact = await prisma.auditLog.aggregate({
            _sum: { financialImpactCents: true },
            where: {
                storeId,
                action: { contains: 'DESCONTO', mode: 'insensitive' },
                createdAt: { gte: startOfMonth }
            }
        });

        // Impacto financeiro de estornos no mês (Usando o novo padrão de centavos)
        const refundsImpact = await prisma.auditLog.aggregate({
            _sum: { financialImpactCents: true },
            where: {
                storeId,
                action: { contains: 'ESTORNO', mode: 'insensitive' },
                createdAt: { gte: startOfMonth }
            }
        });

        return {
            criticalToday,
            discountsAboveLimit,
            cancellationsMonth,
            totalActionsMonth,
            cancellationsImpact: (cancellationsImpact._sum.financialImpactCents || 0) / 100, // Convertido para exibição no Dashboard legível
            discountsImpact: (discountsImpact._sum.financialImpactCents || 0) / 100,
            refundsImpact: (refundsImpact._sum.financialImpactCents || 0) / 100
        };
    }
}

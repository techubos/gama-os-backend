import { prisma } from '../../config/database.js';
import { NotFoundError, AppError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';
import { PeriodService } from '../finances/period.service.js';
import { cacheService } from '../../services/cache.service.js';
import { DashboardService } from '../dashboard/dashboard.service.js';
import { AuditService } from '../../services/audit-service.js';
import { OSStatus, Prisma, UserRole } from '@prisma/client';
import { ListServiceOrdersInput } from './service-order.schemas.js';
import { ServiceOrderService } from './service-order.service.js';

// Helper: início do dia em UTC (evita drift de timezone entre meses)
function startOfDayUTC(date: Date = new Date()): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export class ServiceOrderListService {
    /**
     * Lista OS com paginação, busca e filtros.
     */
    static async list(storeId: string, input: ListServiceOrdersInput) {
        const { page, limit, search, status, technicianId, paymentStatus, sortBy, sortOrder } = input;
        const skip = (page - 1) * limit;

        // Cache key basado en parámetros de consulta
        const cacheKey = cacheService.buildCacheKey('os-list', storeId, {
            page, limit, search, status, technicianId, paymentStatus, sortBy, sortOrder
        });

        // Solo cachear primera página (datos más estables)
        const cached = page === 1 ? await cacheService.getCache(cacheKey) : null;
        if (cached) return cached;

        const where: Prisma.ServiceOrderWhereInput = { storeId };

        if (status) {
            const statuses = status.split(',') as OSStatus[];
            where.status = { in: statuses };
        }
        if (technicianId) where.technicianId = technicianId;
        if (paymentStatus) where.paymentStatus = paymentStatus as Prisma.EnumPaymentStatusFilter;
        if (search) {
            where.OR = [
                { osNumber: { equals: parseInt(search) || -1 } },
                { client: { name: { contains: search, mode: 'insensitive' } } },
                { deviceImei: { contains: search, mode: 'insensitive' } },
                { deviceModel: { contains: search, mode: 'insensitive' } },
            ];
        }

        const [orders, total] = await Promise.all([
            prisma.serviceOrder.findMany({
                where: { storeId, ...where },
                skip,
                take: limit,
                orderBy: { [sortBy!]: sortOrder },
                include: {
                    client: { select: { id: true, name: true, phone: true } },
                    technician: { select: { id: true, name: true } },
                    warranties: { where: { status: 'ACTIVE' }, select: { endDate: true } },
                },
            }),
            prisma.serviceOrder.count({ where }),
        ]);

        // ── Stats enriquecido para o header da listagem ─────────────────────
        const now = Date.now();

        // Enrich client data with recurrence and defaulter indicators
        const clientIds = [...new Set(orders.map((o: { clientId: string | null }) => o.clientId).filter(Boolean))];

        // Get client OS counts and unpaid amounts
        const clientStats = await prisma.serviceOrder.groupBy({
            by: ['clientId'],
            where: { storeId, clientId: { in: clientIds as string[] } },
            _count: true,
            _sum: { totalAmount: true, paidAmount: true },
        });

        const clientStatsMap = new Map(
            clientStats.map((cs: typeof clientStats[number]) => [
                cs.clientId,
                {
                    osCount: cs._count as number,
                    unpaid: (Number(cs._sum.totalAmount) || 0) - (Number(cs._sum.paidAmount) || 0),
                }
            ])
        );

        // Enrich orders with client indicators + derived financial/SLA fields (100% backend)
        const enrichedOrders = orders.map((order: typeof orders[number]) => {
            const cStats = order.clientId ? clientStatsMap.get(order.clientId) : null;

            // ── Saldo a pagar ──────────────────────────────────────────────
            const balanceDue = Math.max(0, Number(order.totalAmount) - Number(order.paidAmount));

            // ── Lucro estimado = total - (peças + mão-de-obra) ─────────────
            const profitEstimate = Math.max(0,
                Number(order.totalAmount) - Number(order.partsCost) - Number(order.laborCost)
            );

            // ── Dias parado = dias desde a última atualização ─────────────
            const daysStale = Math.floor((now - new Date(order.updatedAt).getTime()) / 86_400_000);

            // ── SLA ──────────────────────────────────────────────────────
            let slaDaysRemaining: number | null = null;
            let slaStatus: 'ok' | 'warn' | 'over' | 'ready' | null = null;

            if (order.estimatedDate) {
                const diffMs = new Date(order.estimatedDate).getTime() - now;
                slaDaysRemaining = Math.ceil(diffMs / 86_400_000);
                if (order.status === 'WAITING_PICKUP' || order.status === 'DELIVERED') {
                    slaStatus = 'ready';
                } else if (slaDaysRemaining < 0) {
                    slaStatus = 'over';
                } else if (slaDaysRemaining <= 1) {
                    slaStatus = 'warn';
                } else {
                    slaStatus = 'ok';
                }
            }

            return {
                ...order,
                client: order.client ? {
                    ...order.client,
                    osCount: (cStats as any)?.osCount || 1,
                    isRecurrent: ((cStats as any)?.osCount || 1) > 1,
                    isDefaulter: ((cStats as any)?.unpaid || 0) > 0,
                } : null,
                // ── Campos derivados — calculados no backend ──────────────
                balanceDue,
                profitEstimate,
                daysStale,
                slaDaysRemaining,
                slaStatus,
            };
        });

        // ✅ Otimizado: Cálculos agora ocorrem exclusivamente no Banco de Dados
        const [statusAgg, criticalSLA, pendingAgg] = await Promise.all([
            // Status counts
            prisma.serviceOrder.groupBy({
                by: ['status'],
                where: { storeId },
                _count: true,
            }),
            // SLA Crítico (Atrasados ou vencendo hoje)
            prisma.serviceOrder.count({
                where: {
                    storeId,
                    status: { notIn: ['DELIVERED', 'CANCELLED'] },
                    estimatedDate: { lt: new Date(now) }
                }
            }),
            // Saldo pendente (Apenas ordens ativas)
            prisma.serviceOrder.aggregate({
                where: { storeId, status: { notIn: ['DELIVERED', 'CANCELLED'] } },
                _sum: { totalAmount: true, paidAmount: true }
            })
        ]);

        const statusCounts = statusAgg.reduce((acc: Record<string, number>, s: typeof statusAgg[number]) => {
            acc[s.status] = s._count as number;
            return acc;
        }, {} as Record<string, number>);

        const ready = statusCounts['WAITING_PICKUP'] || 0;
        const totalRevenue = Number(pendingAgg._sum.totalAmount || 0);
        const pendingBalance = Math.max(0, Number(pendingAgg._sum.totalAmount || 0) - Number(pendingAgg._sum.paidAmount || 0));

        const result = {
            data: enrichedOrders,
            stats: { ...statusCounts, criticalSLA, ready, totalRevenue, pendingBalance },
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
        };

        // Cache por 30 segundos solo para primera página
        if (page === 1) {
            await cacheService.setCache(cacheKey, result, 30);
        }

        return result;
    }

    /**
     * Retorna métricas enriquecidas para a Central Operacional (Kanban, Agenda e Insights)
     */
    static async getOperationalMetrics(storeId: string) {
        const cacheKey = cacheService.buildCacheKey('os-metrics', storeId);
        const cached = await cacheService.getCache(cacheKey);
        if (cached) return cached;

        const globalMetricsAgg = await prisma.serviceOrder.aggregate({
            where: { storeId, status: { notIn: ['DELIVERED', 'CANCELLED'] } },
            _sum: { totalAmount: true, paidAmount: true },
            _count: true
        });

        const osList = await prisma.serviceOrder.findMany({
            where: {
                storeId,
                status: { notIn: ['DELIVERED', 'CANCELLED'] },
                estimatedDate: { not: null }
            },
            take: 500,
            select: {
                id: true,
                osNumber: true,
                status: true,
                priority: true,
                deviceModel: true,
                estimatedDate: true,
                technicianId: true,
                client: { select: { name: true } }
            },
            orderBy: { estimatedDate: 'asc' }
        });

        const technicians = await prisma.user.findMany({
            where: {
                storeId,
                role: { in: ['TECHNICIAN', 'TECHNICIAN_SELLER'] as UserRole[] }
            },
            take: 100,
            select: { id: true, name: true }
        });

        // OTIMIZADO: groupBy no banco ao invés de filter/reduce em memória
        const techStats = await prisma.serviceOrder.groupBy({
            by: ['technicianId'],
            where: {
                storeId,
                status: { notIn: ['DELIVERED', 'CANCELLED'] },
                technicianId: { not: null }
            },
            _count: true,
            _sum: { totalAmount: true, paidAmount: true }
        });

        const techStatsMap = new Map<string, typeof techStats[number]>(techStats.map((t: typeof techStats[number]) => [t.technicianId, t]));

        // Contagem de OS atrasadas (>3 dias) via aggregate no banco
        const threeDaysAgo = new Date();
        threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

        const techDelayed = await prisma.serviceOrder.groupBy({
            by: ['technicianId'],
            where: {
                storeId,
                status: { notIn: ['DELIVERED', 'CANCELLED'] },
                technicianId: { not: null },
                createdAt: { lt: threeDaysAgo }
            },
            _count: true
        });

        const techDelayedMap = new Map<string, number>(techDelayed.map((t: typeof techDelayed[number]) => [t.technicianId, t._count]));

        // Capacidade com dados do banco
        const techCapacity = technicians.map((tech: any) => {
            const stats = techStatsMap.get(tech.id);
            const orderCount = stats?._count || 0;
            const delayedCount = techDelayedMap.get(tech.id) || 0;
            const pendingRevenue = (Number(stats?._sum?.totalAmount) || 0) - (Number(stats?._sum?.paidAmount) || 0);

            return {
                id: tech.id,
                name: tech.name,
                orderCount,
                delayedCount,
                revenuePending: pendingRevenue
            };
        });

        // SLA crítico: aggregate no banco — apenas ordens realmente atrasadas (>5 dias sem movimento)
        const fiveDaysAgo = new Date();
        fiveDaysAgo.setDate(fiveDaysAgo.getDate() - 5);

        const criticalSLA = await prisma.serviceOrder.count({
            where: {
                storeId,
                status: { notIn: ['DELIVERED', 'CANCELLED'] },
                createdAt: { lt: fiveDaysAgo }
            }
        });

        // Urgent: ordens com prioridade URGENT (separado do SLA overdue)
        const urgentCount = await prisma.serviceOrder.count({
            where: {
                storeId,
                status: { notIn: ['DELIVERED', 'CANCELLED'] },
                priority: 'URGENT' as any
            }
        });

        // Lead time médio: Prisma não suporta _avg em campos DateTime (causa 500).
        // Calculamos via _min createdAt + _max completedAt das OS entregue como proxy.
        const leadTimeQuery = await prisma.serviceOrder.findMany({
            where: {
                storeId,
                status: 'DELIVERED',
                completedAt: { not: null }
            },
            select: { createdAt: true, completedAt: true },
            take: 100,
            orderBy: { completedAt: 'desc' }
        });

        const avgLeadTime = leadTimeQuery.length > 0
            ? leadTimeQuery.reduce((sum: number, os: { createdAt: Date; completedAt: Date | null }) => {
                const ms = (new Date(os.completedAt!).getTime() - new Date(os.createdAt).getTime());
                return sum + ms / (1000 * 3600 * 24);
              }, 0) / leadTimeQuery.length
            : 0;

        // Agregar dados para resultado final
        const totalActive = globalMetricsAgg._count;
        const totalRevenuePending = Number(globalMetricsAgg._sum.totalAmount || 0) - Number(globalMetricsAgg._sum.paidAmount || 0);

        // Montar agenda a partir dos dados do banco
        const agenda = osList.map((os: any) => ({
            id: os.id,
            title: `OS #${os.osNumber} - ${os.deviceModel}`,
            start: os.estimatedDate,
            allDay: true,
            extendedProps: {
                status: os.status,
                priority: os.priority,
                clientName: os.client?.name
            }
        }));

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const deliveredTodayAgg = await prisma.serviceOrder.aggregate({
            where: {
                storeId,
                status: 'DELIVERED',
                deliveredAt: { gte: today }
            },
            _sum: { totalAmount: true },
            _count: true
        });

        const todayRevenue = Number(deliveredTodayAgg._sum.totalAmount || 0);
        const todayOsFinished = deliveredTodayAgg._count;

        // Meta diária dinâmica: média histórica de OS concluídas por dia útil do mês atual
        // Calcula quantos dias úteis já se passaram no mês e deriva meta mensal razonable
        const now = new Date();
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        const dayOfMonth = now.getDate();
        const workDaysElapsed = Math.max(1, Math.round(dayOfMonth * 5 / 7)); // aproximação
        const dailyGoal = totalActive > 0 ? Math.max(1, Math.round(totalActive / workDaysElapsed)) : 4;

        const result = {
            osList,
            agenda,
            techCapacity,
            metrics: {
                totalActive,
                totalRevenuePending,
                criticalSLA,
                urgentCount,
                avgLeadTime: Math.round(avgLeadTime * 10) / 10,
                efficiency: totalActive > 0 ? Math.round(((totalActive - criticalSLA - urgentCount) / totalActive) * 100) : 100,
                todayRevenue,
                todayOsFinished,
                dailyGoal
            }
        };

        await cacheService.setCache(cacheKey, result, 30);
        return result;
    }

    /**
     * Atualização rápida via Kanban (Central Operacional)
     * CORRIGIDO: Agora usa updateStatus para garantir que StatusHistory,
     * datas e garantia sejam registrados corretamente.
     */
    static async updateKanbanStatus(storeId: string, id: string, userId: string, status: any, technicianId?: string) {
        // Se o técnico mudou, atualizar separadamente
        if (technicianId) {
            await prisma.serviceOrder.update({
                where: { id, storeId },
                data: { technicianId }
            });
        }

        // Usar o fluxo completo de updateStatus para registrar tudo
        return await ServiceOrderService.updateStatus(storeId, id, userId, { status });
    }
}

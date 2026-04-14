import { prisma } from '../../config/database.js';
import { NotFoundError, ConflictError } from '../../utils/errors.js';
import { CreateClientInput, UpdateClientInput, ListClientsInput } from './client.schemas.js';
import { Prisma } from '@prisma/client';
import { cacheService } from '../../services/cache.service.js';
import { randomUUID, createHash } from 'crypto';
import { sanitizeString } from '../../utils/validation.utils.js';

/**
 * Mask sensitive LGPD fields for API responses.
 * CPF/CNPJ: show last 4 digits only
 * Phone: mask middle digits
 * Email: show domain only
 */
function maskPII(value: string | null | undefined, type: 'cpfCnpj' | 'phone' | 'email'): string {
    if (!value) return '';
    if (type === 'cpfCnpj') {
        // Show last 4 chars (last 2 digits of CPF or CNPJ)
        return '***.' + value.slice(-4);
    }
    if (type === 'phone') {
        if (value.length <= 4) return '****';
        return value.slice(0, 3) + '****' + value.slice(-2);
    }
    if (type === 'email') {
        const [local, domain] = value.split('@');
        if (!domain) return '***';
        return local.slice(0, 2) + '***@' + domain;
    }
    return '***';
}

export class ClientService {
    /**
     * Lista clientes com paginação, busca e filtros.
     * SEMPRE filtra por storeId (multi-tenancy).
     */
    static async list(storeId: string, input: ListClientsInput) {
        const { page, limit, search, status, sortBy, sortOrder } = input;
        const skip = (page - 1) * limit;

        // Cache key basado en parámetros de consulta
        const cacheKey = cacheService.buildCacheKey('client-list', storeId, {
            page, limit, search, status, sortBy, sortOrder
        });
        
        const cached = await cacheService.getCache(cacheKey);
        if (cached) return cached;

        const where: Prisma.ClientWhereInput = { storeId };

        // ⚠️ LGPD: Sempre filtrar clientes deletados (soft delete)
        // Clientes com deletedAt são considerados "deletados" e não aparecem nas listas
        where.deletedAt = null;

        // Filtro de status
        if (status === 'active') where.isActive = true;
        if (status === 'inactive') where.isActive = false;

        // Busca por texto
        if (search) {
            where.OR = [
                { name: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
                { cpfCnpj: { contains: search, mode: 'insensitive' } },
            ];
        }

        const [clients, total] = await Promise.all([
            prisma.client.findMany({
                where: { storeId, ...where },
                skip,
                take: limit,
                orderBy: { [sortBy!]: sortOrder },
                include: {
                    _count: {
                        select: { serviceOrders: true },
                    },
                    serviceOrders: {
                        where: { status: { notIn: ['DELIVERED', 'CANCELLED'] } },
                        select: { id: true, status: true },
                    },
                },
            }),
            prisma.client.count({ where: { storeId, ...where } }),
        ]);

        // Calcular métricas para cada cliente
        const enriched = clients.map((client: any) => {
            const openOrders = client.serviceOrders.length;
            return {
                ...client,
                totalOrders: client._count.serviceOrders,
                openOrders,
                serviceOrders: undefined,
                _count: undefined,
            };
        });

        // CORRIGE MÉDIO 14: Usa 'items' em vez de 'data' para evitar tripla nestagem
        const result = {
            items: enriched,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };

        // Cache por 60 segundos
        await cacheService.setCache(cacheKey, result, 60);
        
        return result;
    }

    /**
     * Retorna estatísticas de clientes para KPIs.
     * CORRIGE MÉDIO 13: Antes usava filter() na página atual (errado).
     * Agora usa counts reais do banco de dados.
     */
    static async getStats(storeId: string) {
        const [
            total,
            activeCount,
            inactiveCount,
            withOpenOSCount,
        ] = await Promise.all([
            prisma.client.count({ where: { storeId, deletedAt: null } }),
            prisma.client.count({ where: { storeId, deletedAt: null, isActive: true } }),
            prisma.client.count({ where: { storeId, deletedAt: null, isActive: false } }),
            // Clientes com OS em aberto (não DELIVERED nem CANCELLED)
            prisma.serviceOrder.groupBy({
                by: ['clientId'],
                where: {
                    storeId,
                    status: { notIn: ['DELIVERED', 'CANCELLED'] },
                },
            }),
        ]);

        return {
            total,
            activeCount,
            inactiveCount,
            withOpenOSCount: withOpenOSCount.length,
        };
    }

    /**
     * Cria um novo cliente.
     */
    static async create(storeId: string, input: CreateClientInput) {
        // ✅ ATOMIC: Verificar duplicata e criar dentro da mesma transação
        const client = await prisma.$transaction(async (tx: typeof prisma) => {
            // Verificar duplicata por CPF/CNPJ dentro da loja
            if (input.cpfCnpj) {
                const existing = await tx.client.findFirst({
                    where: { storeId, cpfCnpj: input.cpfCnpj },
                });
                if (existing) {
                    throw new ConflictError('Client with this CPF/CNPJ already exists');
                }
            }

            return await tx.client.create({
                data: {
                    storeId,
                    ...input,
                    portalToken: randomUUID(), // CRITICAL: Generated at creation for client portal access
                    email: input.email || null,
                    phone: input.phone || null,
                    phone2: input.phone2 || null,
                    cpfCnpj: input.cpfCnpj || null,
                    birthDate: input.birthDate ? new Date(input.birthDate) : null,
                    zipCode: input.zipCode || null,
                    street: input.street || null,
                    number: input.number || null,
                    complement: input.complement || null,
                    neighborhood: input.neighborhood || null,
                    city: input.city || null,
                    state: input.state || null,
                    notes: input.notes || null,
                    source: input.source || null,
                },
            });
        });

        // Invalidar cache de lista
        await cacheService.invalidateCache(`v1:${storeId}:client-list:*`);
        
        return client;
    }

    /**
     * Retorna cliente pelo ID com visão 360°.
     * Inclui OS, totais financeiros e histórico.
     *
     * NOTA: Não atualiza health score aqui - isso era um side-effect anti-pattern.
     * Health score deve ser atualizado separadamente via cronjob ou via atualização explícita.
     */
    static async getById(storeId: string, clientId: string) {
        const client = await prisma.client.findFirst({
            where: { id: clientId, storeId, deletedAt: null },
            include: {
                serviceOrders: {
                    orderBy: { createdAt: 'desc' },
                    include: {
                        technician: {
                            select: { id: true, name: true },
                        },
                        payments: true,
                    },
                },
                sales: {
                    where: { status: 'COMPLETED' },
                    orderBy: { createdAt: 'desc' },
                }
            },
        });

        if (!client) {
            throw new NotFoundError('Client');
        }

        // --- MÉTRICAS DE OS ---
        const osMetrics = {
            count: client.serviceOrders.length,
            open: client.serviceOrders.filter((os: any) => !['DELIVERED', 'CANCELLED'].includes(os.status)).length,
            revenue: client.serviceOrders.filter((os: any) => os.status !== 'CANCELLED').reduce((sum: number, os: any) => sum + os.totalAmount, 0),
            paid: client.serviceOrders.filter((os: any) => os.status !== 'CANCELLED').reduce((sum: number, os: any) => sum + os.paidAmount, 0),
        };

        // --- MÉTRICAS DE VENDAS ---
        const saleMetrics = {
            count: (client as any).sales.length,
            revenue: (client as any).sales.reduce((sum: number, sale: any) => sum + (sale.netAmount || 0), 0),
            paid: (client as any).sales.reduce((sum: number, sale: any) => sum + (sale.netAmount || 0), 0), // Assumimos que venda PDV COMPLETED está paga
        };

        // --- MÉTRICAS CONSOLIDADAS ---
        const totalOrders = osMetrics.count + saleMetrics.count;
        const totalRevenue = osMetrics.revenue + saleMetrics.revenue;
        const totalSpent = osMetrics.paid + saleMetrics.paid;
        const pendingAmount = totalRevenue - totalSpent;
        const avgTicket = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

        // Determinar score do cliente
        let score: 'premium' | 'normal' | 'risk' = 'normal';
        if (totalOrders >= 5 && totalRevenue >= 300000) score = 'premium'; // R$ 3.000+
        if (pendingAmount > 0 && totalOrders < 2) score = 'risk';

        // Determinar status ativo/inativo e dias desde última visita
        const lastOs = client.serviceOrders[0];
        const lastSale = (client as any).sales[0];

        const lastActivityDate = [lastOs?.createdAt, lastSale?.createdAt]
            .filter(Boolean)
            .sort((a, b) => b!.getTime() - a!.getTime())[0];

        const daysSinceLastVisit = lastActivityDate
            ? Math.floor((Date.now() - lastActivityDate.getTime()) / (1000 * 60 * 60 * 24))
            : null;

        return {
            id: client.id,
            name: client.name,
            cpfCnpj: maskPII(client.cpfCnpj, 'cpfCnpj'),
            email: maskPII(client.email, 'email'),
            phone: maskPII(client.phone, 'phone'),
            phone2: maskPII(client.phone2, 'phone'),
            birthDate: client.birthDate,
            zipCode: client.zipCode,
            street: client.street,
            number: client.number,
            complement: client.complement,
            neighborhood: client.neighborhood,
            city: client.city,
            state: client.state,
            deletedAt: client.deletedAt,
            createdAt: client.createdAt,
            updatedAt: client.updatedAt,
            metrics: {
                totalOrders,
                openOrders: osMetrics.open,
                totalSpent,       // centavos
                totalRevenue,     // centavos
                pendingAmount,    // centavos
                avgTicket,        // centavos
                score,
                daysSinceLastVisit,
            },
            // Novos campos de saúde
            healthData: {
                healthScore: (client as any).healthScore || 0,
                healthStatus: (client as any).healthStatus || 'new',
                lastActivityAt: (client as any).lastActivityAt,
                inactiveSince: (client as any).inactiveSince,
                inactiveLevel: (client as any).inactiveLevel || 'none',
                reactivatedAt: (client as any).reactivatedAt,
            },
            serviceOrders: client.serviceOrders,
            sales: client.sales,
        };
    }

    /**
     * Atualiza um cliente.
     */
    static async update(storeId: string, clientId: string, input: UpdateClientInput) {
        // SECURITY FIX: Wrap in transaction to make check-and-update atomic (no TOCTOU gap)
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // Verificar existência
            const existing = await tx.client.findFirst({
                where: { id: clientId, storeId, deletedAt: null },
            });

            if (!existing) {
                throw new NotFoundError('Client');
            }

            // Verificar duplicata de CPF/CNPJ
            if (input.cpfCnpj && input.cpfCnpj !== existing.cpfCnpj) {
                const duplicate = await tx.client.findFirst({
                    where: { storeId, cpfCnpj: input.cpfCnpj, NOT: { id: clientId } },
                });
                if (duplicate) {
                    throw new ConflictError('Client with this CPF/CNPJ already exists');
                }
            }

            const updateData: Prisma.ClientUpdateInput = {};
            if (input.name !== undefined) updateData.name = input.name;
            if (input.email !== undefined) updateData.email = input.email || null;
            if (input.phone !== undefined) updateData.phone = input.phone || null;
            if (input.phone2 !== undefined) updateData.phone2 = input.phone2 || null;
            if (input.cpfCnpj !== undefined) updateData.cpfCnpj = input.cpfCnpj || null;
            if (input.birthDate !== undefined) updateData.birthDate = input.birthDate ? new Date(input.birthDate) : null;
            if (input.zipCode !== undefined) updateData.zipCode = input.zipCode || null;
            if (input.street !== undefined) updateData.street = input.street || null;
            if (input.number !== undefined) updateData.number = input.number || null;
            if (input.complement !== undefined) updateData.complement = input.complement || null;
            if (input.neighborhood !== undefined) updateData.neighborhood = input.neighborhood || null;
            if (input.city !== undefined) updateData.city = input.city || null;
            if (input.state !== undefined) updateData.state = input.state || null;
            if (input.notes !== undefined) updateData.notes = input.notes || null;
            if (input.source !== undefined) updateData.source = input.source || null;

            const client = await tx.client.update({
                where: { id: clientId, storeId },
                data: updateData,
            });

            return client;
        }, {
            isolationLevel: 'Serializable',
        }).then(async (client: Prisma.ClientGetPayload<{}>) => {
            // Invalidar cache after transaction commits
            await cacheService.invalidateCache(`v1:${storeId}:client-list:*`);
            await cacheService.invalidateCache(`v1:${storeId}:client-detail:*`);
            return client;
        });
    }

    // ==========================================
    // LGPD: DIREITO AO ESQUECIMENTO (Art. 17)
    // ==========================================

    /**
     * Anonimiza um cliente para cumprir LGPD "Direito ao Esquecimento".
     *
     * ⚠️ CRÍTICO: Este método NUNCA deleta dados — apenas anonimiza.
     * - Dados pessoais (nome, email, phone, cpfCnpj, endereço) são substituídos
     * - Histórico financeiro é MANTIDO (não é dado pessoal, é dado transacional)
     * - Registros são marcados com deletedAt para rastreabilidade
     *
     * @param storeId - ID da loja (tenant)
     * @param clientId - ID do cliente a ser anonimizado
     * @param userId - ID do usuário que solicitou a anonimização
     * @param reason - Motivo da solicitação (LGPD request, etc.)
     */
    static async anonymize(storeId: string, clientId: string, userId: string, reason: string): Promise<void> {
        const sanitizedReason = sanitizeString(reason).slice(0, 500);

        await prisma.$transaction(async (ptx: Prisma.TransactionClient) => {
            // SECURITY: Read inside transaction to prevent TOCTOU race
            const client = await ptx.client.findFirst({
                where: { id: clientId, storeId },
            });

            if (!client) {
                throw new NotFoundError('Client');
            }

            // Gerar hash anônimo único para identificação (não-reversível sem o salt)
            const anonHash = createHash('sha256')
                .update(`${clientId}:${Date.now()}:LGPD_ANON`)
                .digest('hex').substring(0, 12);

            const now = new Date();

            // Anonimizar dados pessoais — TODOS os campos com PII
            await ptx.client.update({
                where: { id: clientId, storeId },
                data: {
                    // Dados pessoais → valores anônimos
                    name: `[ANONYMIZED-${anonHash}]`,
                    email: `anon_${anonHash}@lgpd.deleted`,
                    phone: `00000000000`,
                    phone2: null,
                    cpfCnpj: null,
                    birthDate: null,
                    // Endereço → removido
                    zipCode: null,
                    street: null,
                    number: null,
                    complement: null,
                    neighborhood: null,
                    city: null,
                    state: null,
                    // Dados extras
                    notes: null,
                    source: null,
                    // Portal token → invalidado
                    portalToken: null,
                    // Soft delete timestamp
                    deletedAt: now,
                    // Manter isActive = false para indicar inativado
                    isActive: false,
                },
            });

            // Audit log com dados da operação (sem PII) — dentro da transação para atomicidade
            const { AuditService } = await import('../../services/audit-service.js');
            await AuditService.log({
                storeId,
                userId,
                module: 'CLIENTS',
                action: 'CLIENT_ANONYMIZED',
                recordId: clientId,
                recordType: 'Client',
                previousData: {
                    originalId: clientId,
                    anonymizedHash: anonHash,
                    reason: sanitizedReason,
                    anonymizedAt: now.toISOString(),
                },
                newData: {
                    anonymizedHash: anonHash,
                    reason: sanitizedReason,
                    anonymizedAt: now.toISOString(),
                },
                riskLevel: 'HIGH',
                metadata: { lgpdRequest: true, reason: sanitizedReason },
            });
        });

        // Invalidar todos os caches relacionados
        await cacheService.invalidateCache(`v1:${storeId}:client-list:*`);
        await cacheService.invalidateCache(`v1:${storeId}:client-detail:*`);
    }

    // ==========================================
    // LGPD: PORTABILIDADE DE DADOS (Art. 18)
    // ==========================================

    /**
     * Exporta TODOS os dados de um cliente em formato JSON.
     * Usado para cumprir LGPD "Direito à Portabilidade".
     *
     * Inclui: dados pessoais, OS, vendas, garantias, interações.
     */
    static async exportClientData(storeId: string, clientId: string, requestingUserId: string): Promise<object> {
        const client = await prisma.client.findFirst({
            where: { id: clientId, storeId, deletedAt: null },
        });

        if (!client) {
            throw new NotFoundError('Client');
        }

        // Buscar todos os dados relacionados (LGPD export - limits prevent OOM on large datasets)
        const [serviceOrders, sales, warranties, interactions] = await Promise.all([
            prisma.serviceOrder.findMany({
                where: { clientId, storeId },
                orderBy: { createdAt: 'desc' },
                take: 1000, // SECURITY: hard limit to prevent unbounded export DoS
            }),
            prisma.sale.findMany({
                where: { clientId, storeId },
                orderBy: { createdAt: 'desc' },
                take: 1000, // SECURITY: hard limit to prevent unbounded export DoS
            }),
            prisma.warranty.findMany({
                where: { clientId, storeId },
                orderBy: { createdAt: 'desc' },
                take: 500, // SECURITY: hard limit to prevent unbounded export DoS
            }),
            prisma.clientInteraction.findMany({
                where: { clientId, storeId },
                orderBy: { createdAt: 'desc' },
                take: 1000, // SECURITY: hard limit to prevent unbounded export DoS
            }),
        ]);

        // Dados do cliente (com PII mascarado para LGPD Art. 18 - Portabilidade)
        const exportData = {
            meta: {
                exportedAt: new Date().toISOString(),
                storeId,
                clientId,
                lgpdArticle: 'Art. 18 - Direito à Portabilidade',
                dataSubject: client.name, // Dado pessoal - quem pediu
            },
            clientData: {
                id: client.id,
                name: client.name,
                email: maskPII(client.email, 'email'),
                phone: maskPII(client.phone, 'phone'),
                phone2: maskPII(client.phone2, 'phone'),
                cpfCnpj: maskPII(client.cpfCnpj, 'cpfCnpj'),
                birthDate: client.birthDate ? '**/**/****' : null, // Datas de nascimento são sensíveis - mascarar
                address: {
                    zipCode: '*****-***', // CEP mascarado para LGPD
                    street: client.street || '',
                    number: client.number || '',
                    complement: client.complement || '',
                    neighborhood: client.neighborhood || '',
                    city: client.city || '',
                    state: client.state || '',
                },
                createdAt: client.createdAt,
                updatedAt: client.updatedAt,
            },
            serviceOrders: serviceOrders.map((so: any) => ({
                id: so.id,
                osNumber: so.osNumber,
                status: so.status,
                totalAmount: so.totalAmount,
                paidAmount: so.paidAmount,
                createdAt: so.createdAt,
                updatedAt: so.updatedAt,
            })),
            sales: sales.map((s: any) => ({
                id: s.id,
                number: s.number,
                totalAmount: s.totalAmount,
                netAmount: s.netAmount,
                status: s.status,
                createdAt: s.createdAt,
            })),
            warranties: warranties.map((w: any) => ({
                id: w.id,
                warrantyNumber: w.warrantyNumber,
                status: w.status,
                createdAt: w.createdAt,
            })),
            interactions: interactions.map((i: any) => ({
                id: i.id,
                type: i.type,
                content: i.content,
                createdAt: i.createdAt,
            })),
        };

        // Audit log do acesso aos dados
        const { AuditService } = await import('../../services/audit-service.js');
        await AuditService.log({
            storeId,
            userId: requestingUserId,
            module: 'CLIENTS',
            action: 'CLIENT_DATA_EXPORTED',
            recordId: clientId,
            recordType: 'Client',
            newData: { exportedFields: Object.keys(exportData) },
            riskLevel: 'MEDIUM',
            metadata: { lgpdRequest: true, portabilityExport: true },
        });

        return exportData;
    }
}

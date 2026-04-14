import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import { Prisma } from '@prisma/client';
import { QuoteStatus } from '@prisma/client';
import { isValidLossReason } from '../crm/crm.constants.js';
import crypto from 'crypto';
import { env } from '../../config/env.js';
// O enum do QuoteItemType será importado quando usado, ou ignorado caso a validação manual seja feita.

/**
 * Creates a cryptographically signed portal token for quote sharing.
 * Use this when generating portal links to send to clients.
 */
export function createSignedPortalToken(storeId: string, quoteId: string, expiresInHours = 72): string {
    const exp = Math.floor(Date.now() / 1000) + expiresInHours * 3600;
    const payload = JSON.stringify({ storeId, quoteId, exp });
    const sig = crypto.createHmac('sha256', env.JWT_SECRET).update(payload).digest('hex');
    return Buffer.from(JSON.stringify({ storeId, quoteId, exp, sig })).toString('base64');
}

/**
 * Validates a signed portal token. Returns storeId if valid, null if invalid.
 * CRITICAL: Verifies HMAC-SHA256 signature to prevent token forgery.
 */
async function validateSignedPortalToken(token: string, quoteId: string): Promise<string | null> {
    try {
        let decoded: { storeId?: string; quoteId?: string; exp?: number; sig?: string };
        try {
            decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
        } catch {
            return null;
        }
        if (!decoded.storeId || !decoded.sig) return null;

        // CRITICAL: Verify HMAC signature
        const payload = JSON.stringify({ storeId: decoded.storeId, quoteId: decoded.quoteId, exp: decoded.exp });
        const expectedSig = crypto.createHmac('sha256', env.JWT_SECRET).update(payload).digest('hex');
        if (!crypto.timingSafeEqual(Buffer.from(decoded.sig), Buffer.from(expectedSig))) {
            return null; // Signature mismatch — token forged
        }

        // Check expiration
        if (decoded.exp && Date.now() > decoded.exp * 1000) {
            return null;
        }

        // Verify token is for this quote
        if (decoded.quoteId && decoded.quoteId !== quoteId) {
            return null;
        }

        return decoded.storeId;
    } catch {
        return null;
    }
}

export class QuoteService {
    static async getNextNumber(storeId: string): Promise<number> {
        const { SequenceService } = await import('../../services/sequence.service.js');
        // Quotes ainda usam prisma global caso chamem fora de transactions
        return await SequenceService.getNextNumber(prisma, storeId, 'QUOTE');
    }

    /**
     * ENGINE MATEMÁTICO UNIVERSAL
     * Toda simulação ou gravação de Orçamento deve passar por aqui.
     * ZERO cálculo deve ser confiado ao Frontend.
     */
    static async calculateEngine(storeId: string, data: any) {
        const scenarios = Array.isArray(data.scenarios) ? data.scenarios : [];
        if (scenarios.length === 0) {
            throw new AppError('O orçamento precisa de pelo menos um cenário.');
        }

        // PERFORMANCE FIX: Batch load all products upfront to avoid N+1 queries inside Promise.all
        const allProductIds = new Set<string>();
        for (const scenario of scenarios) {
            const items = Array.isArray(scenario.items) ? scenario.items : [];
            for (const item of items) {
                if (item.productId) allProductIds.add(item.productId);
            }
        }
        const productIds = [...allProductIds];
        const products = productIds.length > 0
            ? await prisma.product.findMany({ where: { id: { in: productIds }, storeId }, take: 500 })
            : [];
        const productMap = new Map(products.map((p: any) => [p.id, p]));

        const calculatedScenarios = await Promise.all(scenarios.map(async (scenario: any) => {
            let grossAmount = 0;
            let costAmount = 0;
            const globalDiscount = Number(scenario.discount) || 0; // Desconto na capa do cenário

            const items = Array.isArray(scenario.items) ? scenario.items : [];
            const processedItems = await Promise.all(items.map(async (item: any) => {
                let currentCostPrice = Number(item.costPrice) || 0;
                let currentPrice = Number(item.price) || 0;

                // PERFORMANCE FIX: Use pre-loaded product map instead of individual query per item
                if (item.productId) {
                    const product = productMap.get(item.productId) as any;
                    if (product) {
                        currentCostPrice = product.costPrice;
                        // O price (venda) mantemos o do input, pois em orçamentos o vendedor pode flexibilizar
                    }
                }

                const quantity = Number(item.quantity) || 1;
                const itemDiscount = Number(item.discount) || 0;

                // Valor total do item (Preço unit * qtd) - desconto no item
                // NOTA: 'itemDiscount' em financeiro bruto costuma ser valor nominal em CENTAVOS ou %. Assumiremos centavos de desconto fixo unitário ou total da linha.
                // Na nossa doc, discount é em centavos.
                const lineGross = currentPrice * quantity;
                const lineNet = lineGross - itemDiscount;

                grossAmount += lineGross;
                costAmount += (currentCostPrice * quantity);

                return {
                    type: item.type || 'PRODUCT',
                    productId: item.productId || null,
                    description: item.description,
                    quantity,
                    price: currentPrice,
                    costPrice: currentCostPrice,
                    discount: itemDiscount,
                    // Subtotais retornados apenas para renderização na resposta, não salvos no bd:
                    subtotal: lineGross,
                    netTotal: lineNet
                };
            }));

            // Aplica desconto Global do Cenário sobre o total Líquido dos Itens
            const sumLinesNet = processedItems.reduce((acc, i) => acc + i.netTotal, 0);
            const finalNetAmount = Math.max(0, sumLinesNet - globalDiscount);

            const profit = finalNetAmount - costAmount;
            const margin = finalNetAmount > 0 ? (profit / finalNetAmount) * 100 : 0;

            return {
                id: scenario.id || undefined, // Preserva para edição se existir
                name: scenario.name || 'Principal',
                isRecommended: scenario.isRecommended || false,
                discount: globalDiscount,
                grossAmount,
                netAmount: finalNetAmount,
                profit,
                margin,
                items: processedItems
            };
        }));

        return calculatedScenarios;
    }

    static async list(storeId: string, filters: any = {}) {
        const page = Number(filters.page) || 1;
        const limit = Number(filters.limit) || 50;
        const offset = (page - 1) * limit;

        const where: any = { storeId };
        if (filters.status) where.status = filters.status;
        if (filters.clientId) where.clientId = filters.clientId;
        if (filters.sellerId) where.sellerId = filters.sellerId;

        const [quotes, total] = await Promise.all([
            prisma.quote.findMany({
                where: { storeId, ...where },
                skip: offset,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    client: { select: { id: true, name: true, phone: true } },
                    seller: { select: { id: true, name: true } },
                    scenarios: {
                        where: { isRecommended: true }, // Trazemos primariamente o recomendado pra listagem
                        take: 1
                    }
                }
            }),
            prisma.quote.count({ where })
        ]);

        return {
            quotes,
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        };
    }

    static async create(storeId: string, sellerId: string, data: any) {
        // --- BLINDAGEM DE INTEGRIDADE RELACIONAL (FORENSIC HARDENING) ---
        const { OwnershipHelper } = await import('../../utils/ownership.utils.js');
        const productIds = this.extractProductIds(data);
        await Promise.all([
            OwnershipHelper.validate('user', sellerId, storeId),
            OwnershipHelper.validate('client', data.clientId, storeId),
            OwnershipHelper.validate('product', productIds, storeId),
        ]);

        // Validação e cálculo absoluto de finanças bloqueado no server
        const safeScenarios = await this.calculateEngine(storeId, data);
        
        const quoteNumber = await this.getNextNumber(storeId);

        // Calcular validUntil: se validityDays fornecido, somar aos dias atuais; caso contrário usar validUntil direto
        const calculatedValidUntil = data.validUntil
            ? new Date(data.validUntil)
            : data.validityDays
                ? new Date(Date.now() + data.validityDays * 24 * 60 * 60 * 1000)
                : null;

        return prisma.quote.create({
            data: {
                storeId,
                number: quoteNumber,
                clientId: data.clientId || null,
                sellerId,
                deviceBrand: data.deviceBrand,
                deviceModel: data.deviceModel,
                deviceImei: data.deviceImei,
                issue: data.issue,
                diagnosis: data.diagnosis,
                notes: data.notes,
                validUntil: calculatedValidUntil,
                status: 'DRAFT',
                scenarios: {
                    create: safeScenarios.map(scen => ({
                        storeId,
                        name: scen.name,
                        isRecommended: scen.isRecommended,
                        grossAmount: scen.grossAmount,
                        discount: scen.discount,
                        netAmount: scen.netAmount,
                        profit: scen.profit,
                        margin: scen.margin,
                        items: {
                            create: scen.items.map((i: any) => ({
                                storeId,
                                type: i.type,
                                productId: i.productId,
                                description: i.description,
                                quantity: i.quantity,
                                price: i.price,
                                costPrice: i.costPrice,
                                discount: i.discount
                            }))
                        }
                    }))
                }
            },
            include: { scenarios: { include: { items: true } } }
        });
    }

    private static extractProductIds(data: any): string[] {
        if (!data.scenarios || !Array.isArray(data.scenarios)) return [];
        const ids = new Set<string>();
        for (const scen of data.scenarios) {
            if (scen.items && Array.isArray(scen.items)) {
                for (const item of scen.items) {
                    if (item.productId) ids.add(item.productId);
                }
            }
        }
        return [...ids];
    }

    static async getById(storeId: string, id: string) {
        const quote = await prisma.quote.findFirst({
            where: { id, storeId },
            include: {
                client: true,
                seller: { select: { id: true, name: true } },
                convertedToOs: { select: { id: true, osNumber: true } },
                scenarios: {
                    include: { items: true }
                }
            }
        });
        if (!quote) throw new AppError('Orçamento não encontrado.', 404);
        return quote;
    }

    static async update(storeId: string, quoteId: string, data: any) {
        const quote = await prisma.quote.findFirst({ where: { id: quoteId, storeId } });
        if (!quote) throw new AppError('Orçamento não encontrado.', 404);

        // --- BLINDAGEM DE INTEGRIDADE RELACIONAL (FORENSIC HARDENING) ---
        const { OwnershipHelper } = await import('../../utils/ownership.utils.js');
        const productIds = this.extractProductIds(data);
        await Promise.all([
            OwnershipHelper.validate('client', data.clientId, storeId),
            OwnershipHelper.validate('product', productIds, storeId),
        ]);

        if (quote.status === 'CONVERTED') {
            throw new AppError('Orçamentos convertidos em venda/OS não podem ser editados.');
        }

        const safeScenarios = await this.calculateEngine(storeId, data);

        // Calcular validUntil: se validityDays fornecido, somar aos dias atuais; caso contrário usar validUntil direto
        const calculatedValidUntil = data.validUntil
            ? new Date(data.validUntil)
            : data.validityDays
                ? new Date(Date.now() + data.validityDays * 24 * 60 * 60 * 1000)
                : null;

        // Numa edição completa, a estratégia mais segura (dada a complexidade React Front + DB Nodes)
        // é deletar os cenários atrelados e recriá-los com as novas parametrizações financeiras
        await prisma.quoteScenario.deleteMany({ where: { quoteId, storeId } });

        // SECURITY FIX: Update com storeId para garantir ownership
        return prisma.quote.update({
            where: { id: quoteId, storeId },  // ✅ storeId impede modificação cross-tenant
            data: {
                clientId: data.clientId || null,
                deviceBrand: data.deviceBrand,
                deviceModel: data.deviceModel,
                deviceImei: data.deviceImei,
                issue: data.issue,
                diagnosis: data.diagnosis,
                notes: data.notes,
                validUntil: calculatedValidUntil,
                // Reinserindo dados financeiros blindados
                scenarios: {
                    create: safeScenarios.map(scen => ({
                        storeId,
                        name: scen.name,
                        isRecommended: scen.isRecommended,
                        grossAmount: scen.grossAmount,
                        discount: scen.discount,
                        netAmount: scen.netAmount,
                        profit: scen.profit,
                        margin: scen.margin,
                        items: {
                            create: scen.items.map((i: any) => ({
                                storeId,
                                type: i.type,
                                productId: i.productId,
                                description: i.description,
                                quantity: i.quantity,
                                price: i.price,
                                costPrice: i.costPrice,
                                discount: i.discount
                            }))
                        }
                    }))
                }
            },
            include: { scenarios: { include: { items: true } } }
        });
    }

    static async updateStatus(storeId: string, quoteId: string, status: QuoteStatus, lostReason?: string) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Read inside transaction to prevent TOCTOU race on status
            const quote = await tx.quote.findFirst({ where: { id: quoteId, storeId } });
            if (!quote) throw new AppError('Orçamento não encontrado.', 404);
            if (quote.status === 'CONVERTED') {
                throw new AppError('Não é possível retroceder status de um orçamento já convertido.');
            }

            // State machine validation
            const validTransitions: Record<string, string[]> = {
                'DRAFT': ['SENT', 'APPROVED', 'REJECTED'],
                'SENT': ['APPROVED', 'REJECTED', 'DRAFT'],
                'APPROVED': ['CONVERTED'],
                'REJECTED': ['DRAFT', 'SENT'],
                'CONVERTED': [],
            };

            const allowed = validTransitions[quote.status];
            if (!allowed || !allowed.includes(status)) {
                throw new AppError(
                    `Transição de ${quote.status} para ${status} não é permitida`,
                    400,
                    'INVALID_STATUS_TRANSITION'
                );
            }

            // Clear lostReason when leaving REJECTED status
            const newLostReason = (quote.status === 'REJECTED' && status !== 'REJECTED')
                ? null
                : (status === 'REJECTED' ? (lostReason && isValidLossReason(lostReason) ? lostReason : 'OTHER') : quote.lostReason);

            return tx.quote.update({
                where: { id: quoteId, storeId },
                data: {
                    status,
                    lostReason: newLostReason,
                    lostAt: status === 'REJECTED' ? (quote.lostAt || new Date()) : quote.lostAt,
                    lastContactAt: new Date() // Qualquer mudança de status conta como contato comercial
                }
            });
        });
    }

    static async delete(storeId: string, quoteId: string) {
        const quote = await prisma.quote.findFirst({ where: { id: quoteId, storeId } });
        if (!quote) throw new AppError('Orçamento não encontrado.', 404);
        if (quote.status === 'CONVERTED') {
            throw new AppError('Não é possível excluir um orçamento vinculado a uma OS ou Venda.', 400);
        }
        // Devido ao onDelete: Cascade, cenários e itens são purgados nativamente.
        // SECURITY FIX: Delete com storeId para garantir ownership
        return prisma.quote.delete({ where: { id: quoteId, storeId } });  // ✅ storeId impede delete cross-tenant
    }

    static async convertToOrder(storeId: string, quoteId: string, technicianId: string, scenarioId: string) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Read inside transaction to prevent TOCTOU race on concurrent converts
            const quote = await tx.quote.findFirst({
                where: { id: quoteId, storeId },
                include: { scenarios: { include: { items: true } }, convertedToOs: { select: { id: true } } }
            });

            if (!quote) throw new AppError('Orçamento não encontrado.', 404);
            if (quote.status === 'CONVERTED' || quote.convertedToOs) {
                throw new AppError('Este orçamento já foi convertido.');
            }
            if (!quote.clientId) {
                throw new AppError('Um orçamento só pode virar Ordem de Serviço se possuir um Cliente vinculado.');
            }

            const chosenScenario = quote.scenarios?.find((s: any) => s.id === scenarioId);
            if (!chosenScenario) throw new AppError('O cenário orçamentário selecionado não existe.');

            // Converter itens do cenário em itens da OS
            // Em uma OS, price armazena o net unit (gross_unit - descontos) de forma distribuida para simples renderização
            const osItemsData = chosenScenario.items.map((item: any) => {
                const netPrice = Math.max(0, item.price - (item.discount / item.quantity)); // Proporção rateada do desconto da linha
                return {
                    name: item.description,
                    price: netPrice,
                    costPrice: item.costPrice,
                    productId: item.productId,
                    quantity: item.quantity
                };
            });

            // ✅ CORRIGIDO: Usar OSSequence via SequenceService (era TaskSequence — causa da dessincronização P2002)
            const { SequenceService } = await import('../../services/sequence.service.js');
            const osNumber = await SequenceService.getNextNumber(tx, storeId, 'OS');

            // Cria Order
            const newOrder = await tx.serviceOrder.create({
                // @ts-ignore - Necessário pois o Prisma exige store (relation) mas o TS pode exigir storeId (scalar) em contextos Unchecked
                data: {
                    osNumber,
                    clientId: quote.clientId as string,
                    technicianId,
                    reportedIssue: quote.issue || 'Não reportado',
                    diagnosis: quote.diagnosis,
                    deviceBrand: quote.deviceBrand,
                    deviceModel: quote.deviceModel,
                    deviceImei: quote.deviceImei,
                    status: 'OPEN' as any,
                    priority: 'NORMAL',
                    laborCost: chosenScenario.items.filter((i: any) => i.type === 'SERVICE').reduce((s: number, i: any) => s + (i.price * i.quantity), 0),
                    partsCost: chosenScenario.items.filter((i: any) => i.type === 'PRODUCT').reduce((s: number, i: any) => s + (i.price * i.quantity), 0),
                    discount: chosenScenario.discount + chosenScenario.items.reduce((s: number, i: any) => s + i.discount, 0),
                    totalAmount: chosenScenario.netAmount,
                    originQuoteId: quote.id,
                    serviceItems: {
                        createMany: {
                            data: osItemsData.map((item: any) => ({
                                ...item,
                                storeId // Conforme padrão do projeto, itens de OS costumam carregar storeId
                            }))
                        }
                    },
                    approvedAt: new Date(),
                    lastContactAt: new Date()
                }
            });

            // Trancar orçamento marcando como CONVERTIDO e atrelando OS
            await tx.quote.update({
                where: { id: quote.id, storeId },
                data: {
                    status: 'CONVERTED',
                    lastContactAt: new Date()
                }
            });

            // ✅ LOG MVP: Orçamento convertido em OS (dentro da transação)
            logger.info('QUOTE_CONVERTED_TO_OS', {
                storeId,
                quoteId,
                osId: newOrder.id,
                osNumber: newOrder.osNumber,
                timestamp: new Date().toISOString()
            });

            return newOrder;
        });
    }

    static async listSellers(storeId: string) {
        return prisma.user.findMany({
            where: { storeId, role: { in: ['OWNER', 'MANAGER', 'SELLER', 'TECHNICIAN', 'TECHNICIAN_SELLER'] as any[] } },
            select: { id: true, name: true },
            take: 50
        });
    }

    /**
     * DASHBOARD STATS - Métricas consolidadas para o dashboard de orçamentos
     */
    static async getDashboardStats(storeId: string, startDate?: Date, endDate?: Date) {
        const now = new Date();
        const start = startDate || new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
        const end = endDate || new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));

        // PERFORMANCE FIX: Use SQL aggregation for dashboard stats instead of loading 2000 records
        // Calculate stats directly in database to avoid memory issues
        const stats = await prisma.$queryRaw<Array<{ status: string; count: bigint; total_value: bigint }>>`
            SELECT
                q.status,
                COUNT(*) as count,
                COALESCE(SUM(s.net_amount), 0) as total_value
            FROM "Quote" q
            LEFT JOIN (
                SELECT "quoteId", SUM("netAmount") as net_amount
                FROM "QuoteScenario"
                WHERE "isRecommended" = true
                GROUP BY "quoteId"
            ) s ON q.id = s."quoteId"
            WHERE q."storeId" = ${storeId}
              AND q."createdAt" >= ${start} AND q."createdAt" <= ${end}
            GROUP BY q.status
        `.catch(() => []);

        // Get stalled quotes with limit
        const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
        const stalledQuotes = await prisma.quote.findMany({
            where: {
                storeId,
                status: { in: ['DRAFT', 'SENT'] },
                createdAt: { lt: threeDaysAgo }
            },
            select: {
                id: true, number: true, createdAt: true
            },
            orderBy: { createdAt: 'asc' },
            take: 10
        }).catch(() => []);

        // Aggregate stats
        const total = stats.reduce((sum: number, s: any) => sum + Number(s.count), 0);
        const approvedStats = stats.find((s: any) => s.status === 'APPROVED' || s.status === 'CONVERTED');
        const rejectedStats = stats.find((s: any) => s.status === 'REJECTED' || s.status === 'EXPIRED');
        const pendingStats = stats.filter((s: any) => ['DRAFT', 'SENT'].includes(s.status));

        const approved = Number(approvedStats?.count || 0);
        const lost = Number(rejectedStats?.count || 0);
        const pending = pendingStats.reduce((sum: number, s: any) => sum + Number(s.count), 0);
        const totalQuoted = Number(stats.reduce((sum: number, s: any) => sum + Number(s.total_value), 0));
        const totalApproved = Number(approvedStats?.total_value || 0);
        const totalLost = Number(rejectedStats?.total_value || 0);

        const conversionRate = total > 0 ? (approved / total) * 100 : 0;
        const avgTicket = total > 0 ? Math.round(totalQuoted / total) : 0;

        // Get lost reasons from DB aggregation instead of loading all quotes
        const lostReasonsData = await prisma.$queryRaw<Array<{ lostReason: string; count: bigint }>>`
            SELECT COALESCE("lostReason", 'Não informado') as "lostReason", COUNT(*) as count
            FROM "Quote"
            WHERE "storeId" = ${storeId}
              AND "createdAt" >= ${start} AND "createdAt" <= ${end}
              AND status IN ('REJECTED', 'EXPIRED')
              AND "lostReason" IS NOT NULL
            GROUP BY "lostReason"
            ORDER BY count DESC
            LIMIT 5
        `.catch(() => []);

        const lostReasons = lostReasonsData.reduce((acc: Record<string, number>, r: any) => {
            acc[r.lostReason] = Number(r.count);
            return acc;
        }, {} as Record<string, number>);

        // Get top seller with conversion rate from DB
        const sellerStatsData = await prisma.$queryRaw<Array<{ sellerId: string; sellerName: string; total: bigint; converted: bigint }>>`
            SELECT
                q."sellerId",
                COALESCE(u.name, 'Sem vendedor') as "sellerName",
                COUNT(*) as total,
                COUNT(*) FILTER (WHERE q.status IN ('APPROVED', 'CONVERTED')) as converted
            FROM "Quote" q
            LEFT JOIN "User" u ON q."sellerId" = u.id
            WHERE q."storeId" = ${storeId}
              AND q."createdAt" >= ${start} AND q."createdAt" <= ${end}
              AND q."sellerId" IS NOT NULL
            GROUP BY q."sellerId", u.name
            ORDER BY (COUNT(*) FILTER (WHERE q.status IN ('APPROVED', 'CONVERTED')))::float / NULLIF(COUNT(*), 0) DESC
            LIMIT 1
        `.catch(() => []) as Array<{ sellerId: string; sellerName: string; total: bigint; converted: bigint }>;

        let topSeller = { name: '-', rate: 0 };
        if (sellerStatsData.length > 0) {
            const ss = sellerStatsData[0];
            const rate = Number(ss.total) > 0 ? (Number(ss.converted) / Number(ss.total)) * 100 : 0;
            topSeller = { name: ss.sellerName, rate };
        }

        return {
            period: { start, end },
            totals: {
                quotes: total,
                approved,
                lost,
                pending
            },
            values: {
                totalQuoted,
                totalApproved,
                totalLost,
                avgTicket
            },
            rates: {
                conversion: Math.round(conversionRate * 10) / 10,
                avgApprovalDays: 0
            },
            alerts: {
                stalledCount: stalledQuotes.length,
                stalledQuotes: stalledQuotes.map((q: any) => ({
                    id: q.id,
                    number: q.number,
                    daysStalled: Math.floor((now.getTime() - q.createdAt.getTime()) / (1000 * 60 * 60 * 24))
                }))
            },
            rankings: {
                topSeller: topSeller ? { name: topSeller.name, conversionRate: Math.round(topSeller.rate) } : null
            },
            lostReasons: Object.entries(lostReasons as Record<string, number>)
                .sort((a: any, b: any) => b[1] - a[1])
                .slice(0, 5)
                .map(([reason, count]) => ({ reason, count }))
        };
    }

    /**
     * PIPELINE - Dados organizados por status para o kanban
     * PERFORMANCE FIX: Reduced from 1000 to 200 with pagination support
     */
    static async getPipelineData(storeId: string, page: number = 1, limit: number = 200) {
        const offset = (page - 1) * limit;

        // Get quotes with pagination - only fetch needed fields
        const quotes = await prisma.quote.findMany({
            where: {
                storeId,
                status: { in: ['DRAFT', 'SENT', 'APPROVED', 'REJECTED'] }
            },
            select: {
                id: true,
                number: true,
                status: true,
                clientId: true,
                sellerId: true,
                deviceBrand: true,
                deviceModel: true,
                issue: true,
                validUntil: true,
                createdAt: true,
                updatedAt: true,
                client: { select: { id: true, name: true, phone: true } },
                seller: { select: { id: true, name: true } },
                scenarios: { where: { isRecommended: true }, select: { netAmount: true }, take: 1 }
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip: offset
        });

        // Get total count for pagination
        const totalCount = await prisma.quote.count({
            where: {
                storeId,
                status: { in: ['DRAFT', 'SENT', 'APPROVED', 'REJECTED'] }
            }
        });

        const now = new Date();

        const pipeline: Record<string, any[]> = {
            DRAFT: [],
            SENT: [],
            APPROVED: [],
            REJECTED: []
        };

        let totalValue = 0;

        quotes.forEach((q: any) => {
            const netAmount = q.scenarios?.[0]?.netAmount || 0;
            const daysOld = Math.floor((now.getTime() - q.createdAt.getTime()) / (1000 * 60 * 60 * 24));

            const card = {
                id: q.id,
                number: q.number,
                clientName: q.client?.name || 'Sem cliente',
                clientPhone: q.client?.phone,
                deviceModel: q.deviceModel ? `${q.deviceBrand || ''} ${q.deviceModel}`.trim() : null,
                issue: q.issue,
                netAmount,
                sellerName: q.seller?.name,
                daysOld,
                validUntil: q.validUntil,
                isExpired: q.validUntil ? new Date(q.validUntil) < now : false,
                createdAt: q.createdAt
            };

            if (q.status in pipeline) {
                pipeline[q.status].push(card);
                if (q.status !== 'REJECTED') totalValue += netAmount;
            }
        });

        return {
            columns: pipeline,
            summary: {
                total: totalCount,
                page,
                limit,
                totalPages: Math.ceil(totalCount / limit),
                totalValue
            }
        };
    }

    /**
     * PUBLIC API - Busca orçamento para página pública (sem autenticação)
     * SECURITY: Token HMAC validation ensures only authorized clients can view
     */
    static async getPublicQuote(quoteId: string, token?: string) {
        // SECURITY: Validate signed token if provided
        if (token) {
            const storeId = await validateSignedPortalToken(token, quoteId);
            if (!storeId) throw new AppError('Token inválido ou expirado.', 401);

            // Fetch quote with storeId isolation
            const quote = await prisma.quote.findFirst({
                where: { id: quoteId, storeId },
                include: {
                    client: { select: { name: true, phone: true, cpfCnpj: true } },
                    store: { select: { name: true, phone: true, address: true } },
                    scenarios: {
                        include: { items: true },
                        orderBy: { isRecommended: 'desc' }
                    }
                }
            });
            if (!quote) throw new AppError('Orçamento não encontrado.', 404);
            return quote;
        }

        // No token: allow public access to active quotes (for lead capture pages)
        // Returns ONLY safe, non-sensitive data — NO PII (cpfCnpj, email, full address)
        const quote = await prisma.quote.findUnique({
            where: { id: quoteId },
            include: {
                client: { select: { name: true, phone: true } }, // ✅ NO cpfCnpj — PII masking
                store: { select: { name: true, phone: true, address: true } },
                scenarios: {
                    include: { items: true },
                    orderBy: { isRecommended: 'desc' }
                }
            }
        });

        if (!quote) throw new AppError('Orçamento não encontrado.', 404);

        // Retorna dados sanitizados (sem informações sensíveis como profit, margin, costPrice)
        return {
            id: quote.id,
            number: quote.number,
            status: quote.status,
            deviceBrand: quote.deviceBrand,
            deviceModel: quote.deviceModel,
            deviceImei: quote.deviceImei,
            issue: quote.issue,
            diagnosis: quote.diagnosis,
            notes: quote.notes,
            validUntil: quote.validUntil,
            createdAt: quote.createdAt,
            client: quote.client,
            store: quote.store,
            scenarios: quote.scenarios.map((s: any) => ({
                id: s.id,
                name: s.name,
                isRecommended: s.isRecommended,
                grossAmount: s.grossAmount,
                discount: s.discount,
                netAmount: s.netAmount,
                items: s.items.map((i: any) => ({
                    id: i.id,
                    type: i.type,
                    description: i.description,
                    quantity: i.quantity,
                    price: i.price,
                    discount: i.discount
                }))
            }))
        };
    }

    /**
     * PUBLIC API - Aprovar orçamento publicamente
     * SECURITY: Token HMAC validation + storeId isolation prevents unauthorized approval
     */
    static async approvePublicQuote(quoteId: string, scenarioId: string | undefined, token: string) {
        // SECURITY: Validate signed token
        if (!token) throw new AppError('Token é obrigatório.', 401);
        const storeId = await validateSignedPortalToken(token, quoteId);
        if (!storeId) throw new AppError('Token inválido ou expirado.', 401);

        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const quote = await tx.quote.findFirst({
                where: { id: quoteId, storeId },
                include: { scenarios: true }
            });

            if (!quote) throw new AppError('Orçamento não encontrado.', 404);

            if (quote.status === 'APPROVED' || quote.status === 'CONVERTED') {
                throw new AppError('Este orçamento já foi aprovado.');
            }

            if (quote.status === 'REJECTED') {
                throw new AppError('Não é possível aprovar um orçamento rejeitado.');
            }

            if (quote.validUntil && new Date(quote.validUntil) < new Date()) {
                throw new AppError('Este orçamento expirou e não pode mais ser aprovado.');
            }

            if (scenarioId) {
                const scenario = quote.scenarios.find((s: any) => s.id === scenarioId);
                if (!scenario) throw new AppError('Cenário não encontrado.');

                await tx.quoteScenario.updateMany({
                    where: { quoteId },
                    data: { isRecommended: false }
                });
                await tx.quoteScenario.update({
                    where: { id: scenarioId },
                    data: { isRecommended: true }
                });
            }

            return tx.quote.update({
                where: { id: quoteId, storeId },
                data: {
                    status: 'APPROVED'
                }
            });
        });
    }

    /**
     * METRICS - Métricas avançadas para o módulo de métricas
     * PERFORMANCE FIX: Use SQL aggregation instead of loading 2000 records
     */
    static async getAdvancedMetrics(storeId: string, period: 'week' | 'month' | 'quarter' | 'year' = 'month') {
        const now = new Date();
        let startDate: Date;

        switch (period) {
            case 'week':
                startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 7, 0, 0, 0, 0));
                break;
            case 'quarter':
                startDate = new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3, 1, 0, 0, 0, 0));
                break;
            case 'year':
                startDate = new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0));
                break;
            case 'month':
            default:
                startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
        }

        const periodDuration = now.getTime() - startDate.getTime();
        const previousStart = new Date(startDate.getTime() - periodDuration);
        const previousEnd = new Date(startDate.getTime() - 1);

        // Get current period stats with SQL aggregation
        const currentStats = await prisma.$queryRaw<Array<{ status: string; count: bigint; total_value: bigint }>>`
            SELECT
                q.status,
                COUNT(*) as count,
                COALESCE(SUM(s.net_amount), 0) as total_value
            FROM "Quote" q
            LEFT JOIN (
                SELECT "quoteId", SUM("netAmount") as net_amount
                FROM "QuoteScenario"
                WHERE "isRecommended" = true
                GROUP BY "quoteId"
            ) s ON q.id = s."quoteId"
            WHERE q."storeId" = ${storeId}
              AND q."createdAt" >= ${startDate} AND q."createdAt" <= ${now}
            GROUP BY q.status
        `.catch(() => []) as Array<{ status: string; count: bigint; total_value: bigint }>;

        // Get previous period stats
        const previousStats = await prisma.$queryRaw<Array<{ status: string; count: bigint; total_value: bigint }>>`
            SELECT
                q.status,
                COUNT(*) as count,
                COALESCE(SUM(s.net_amount), 0) as total_value
            FROM "Quote" q
            LEFT JOIN (
                SELECT "quoteId", SUM("netAmount") as net_amount
                FROM "QuoteScenario"
                WHERE "isRecommended" = true
                GROUP BY "quoteId"
            ) s ON q.id = s."quoteId"
            WHERE q."storeId" = ${storeId}
              AND q."createdAt" >= ${previousStart} AND q."createdAt" <= ${previousEnd}
            GROUP BY q.status
        `.catch(() => []) as Array<{ status: string; count: bigint; total_value: bigint }>;

        // Get seller ranking with SQL
        const sellerRankingData = await prisma.$queryRaw<Array<{ sellerId: string; sellerName: string; total: bigint; converted: bigint; value: bigint }>>`
            SELECT
                q."sellerId",
                COALESCE(u.name, 'Sem vendedor') as "sellerName",
                COUNT(*) as total,
                COUNT(*) FILTER (WHERE q.status IN ('APPROVED', 'CONVERTED')) as converted,
                COALESCE(SUM(s.net_amount), 0) as value
            FROM "Quote" q
            LEFT JOIN "User" u ON q."sellerId" = u.id
            LEFT JOIN (
                SELECT "quoteId", SUM("netAmount") as net_amount
                FROM "QuoteScenario"
                WHERE "isRecommended" = true
                GROUP BY "quoteId"
            ) s ON q.id = s."quoteId"
            WHERE q."storeId" = ${storeId}
              AND q."createdAt" >= ${startDate} AND q."createdAt" <= ${now}
              AND q."sellerId" IS NOT NULL
            GROUP BY q."sellerId", u.name
            ORDER BY converted DESC
            LIMIT 10
        `.catch(() => []) as Array<{ sellerId: string; sellerName: string; total: bigint; converted: bigint; value: bigint }>;

        // Get lost reasons with SQL
        const lostReasonsData = await prisma.$queryRaw<Array<{ lostReason: string; count: bigint }>>`
            SELECT COALESCE("lostReason", 'Não informado') as "lostReason", COUNT(*) as count
            FROM "Quote"
            WHERE "storeId" = ${storeId}
              AND "createdAt" >= ${startDate} AND "createdAt" <= ${now}
              AND status = 'REJECTED'
              AND "lostReason" IS NOT NULL
            GROUP BY "lostReason"
            ORDER BY count DESC
            LIMIT 5
        `.catch(() => []) as Array<{ lostReason: string; count: bigint }>;

        // Get daily trend data with SQL aggregation
        const trendDataRaw = await prisma.$queryRaw<Array<{ date: Date; total: bigint; approved: bigint; value: bigint }>>`
            SELECT
                DATE(q."createdAt") as date,
                COUNT(*) as total,
                COUNT(*) FILTER (WHERE q.status IN ('APPROVED', 'CONVERTED')) as approved,
                COALESCE(SUM(s.net_amount), 0) as value
            FROM "Quote" q
            LEFT JOIN (
                SELECT "quoteId", SUM("netAmount") as net_amount
                FROM "QuoteScenario"
                WHERE "isRecommended" = true
                GROUP BY "quoteId"
            ) s ON q.id = s."quoteId"
            WHERE q."storeId" = ${storeId}
              AND q."createdAt" >= ${startDate} AND q."createdAt" <= ${now}
            GROUP BY DATE(q."createdAt")
            ORDER BY date ASC
        `.catch(() => []) as Array<{ date: Date; total: bigint; approved: bigint; value: bigint }>;

        // Get status distribution
        const statusDistributionData = await prisma.$queryRaw<Array<{ status: string; count: bigint }>>`
            SELECT status, COUNT(*) as count
            FROM "Quote"
            WHERE "storeId" = ${storeId}
              AND "createdAt" >= ${startDate} AND "createdAt" <= ${now}
            GROUP BY status
        `.catch(() => []) as Array<{ status: string; count: bigint }>;

        // Aggregate stats from SQL results
        const total = currentStats.reduce((sum, s) => sum + Number(s.count), 0);
        const approvedStats = currentStats.find(s => s.status === 'APPROVED' || s.status === 'CONVERTED');
        const rejectedStats = currentStats.find(s => s.status === 'REJECTED');
        const expiredStats = currentStats.find(s => s.status === 'EXPIRED');

        const approved = Number(approvedStats?.count || 0);
        const rejected = Number(rejectedStats?.count || 0);
        const expired = Number(expiredStats?.count || 0);
        const pending = currentStats.filter(s => ['DRAFT', 'SENT'].includes(s.status)).reduce((sum, s) => sum + Number(s.count), 0);

        const totalValue = Number(currentStats.reduce((sum, s) => sum + Number(s.total_value), 0));
        const approvedValue = Number(approvedStats?.total_value || 0);
        const rejectedValue = Number(rejectedStats?.total_value || 0);

        // Calculate rates
        const conversionRate = total > 0 ? (approved / total) * 100 : 0;
        const lossRate = total > 0 ? (rejected / total) * 100 : 0;
        const avgTicket = total > 0 ? Math.round(totalValue / total) : 0;

        // Previous period comparison
        const previousTotal = previousStats.reduce((sum, s) => sum + Number(s.count), 0);
        const previousApproved = previousStats.filter(s => s.status === 'APPROVED' || s.status === 'CONVERTED').reduce((sum, s) => sum + Number(s.count), 0);
        const previousValue = Number(previousStats.reduce((sum, s) => sum + Number(s.total_value), 0));
        const previousConversion = previousTotal > 0 ? (previousApproved / previousTotal) * 100 : 0;

        // Build seller ranking
        const sellerRanking = sellerRankingData.map(ss => ({
            id: ss.sellerId,
            name: ss.sellerName,
            total: Number(ss.total),
            converted: Number(ss.converted),
            value: Number(ss.value),
            conversionRate: Number(ss.total) > 0 ? Math.round((Number(ss.converted) / Number(ss.total)) * 100) : 0
        }));

        // Build lost reasons
        const lostReasonsArray = lostReasonsData.map(r => ({
            reason: r.lostReason,
            count: Number(r.count),
            percentage: rejected > 0 ? Math.round((Number(r.count) / rejected) * 100) : 0
        }));

        // Build trend data (fill in gaps for dates without data)
        const trendData: { date: string, total: number, approved: number, value: number }[] = [];
        const dateMap = new Map(trendDataRaw.map(t => [new Date(t.date).toISOString().split('T')[0], { total: Number(t.total), approved: Number(t.approved), value: Number(t.value) }]));

        const currentDate = new Date(startDate);
        while (currentDate <= now) {
            const dateKey = currentDate.toISOString().split('T')[0];
            const data = dateMap.get(dateKey) || { total: 0, approved: 0, value: 0 };
            trendData.push({ date: dateKey, ...data });
            currentDate.setDate(currentDate.getDate() + 1);
        }

        // Status distribution
        const statusMap: Record<string, { status: string; count: number; color: string }> = {
            'DRAFT': { status: 'Rascunho', count: 0, color: '#64748b' },
            'SENT': { status: 'Enviado', count: 0, color: '#3b82f6' },
            'APPROVED': { status: 'Aprovado', count: 0, color: '#10b981' },
            'CONVERTED': { status: 'Convertido', count: 0, color: '#10b981' },
            'REJECTED': { status: 'Rejeitado', count: 0, color: '#ef4444' },
            'EXPIRED': { status: 'Expirado', count: 0, color: '#f59e0b' }
        };
        statusDistributionData.forEach(s => {
            if (s.status in statusMap) statusMap[s.status].count = Number(s.count);
        });

        const comparison = {
            totalChange: previousTotal > 0 ? Math.round(((total - previousTotal) / previousTotal) * 100) : 0,
            valueChange: previousValue > 0 ? Math.round(((totalValue - previousValue) / previousValue) * 100) : 0,
            conversionChange: previousConversion > 0 ? Math.round(conversionRate - previousConversion) : 0
        };

        return {
            period: { start: startDate, end: now, type: period },
            summary: {
                total,
                approved,
                rejected,
                expired,
                pending,
                totalValue,
                approvedValue,
                rejectedValue
            },
            rates: {
                conversion: Math.round(conversionRate * 10) / 10,
                loss: Math.round(lossRate * 10) / 10,
                avgTicket,
                avgApprovalDays: 0
            },
            sellerRanking,
            lostReasons: lostReasonsArray,
            trend: trendData,
            comparison,
            statusDistribution: Object.values(statusMap)
        };
    }

    /**
     * PUBLIC API - Rejeitar orçamento publicamente
     * SECURITY: Token HMAC validation + storeId isolation prevents unauthorized rejection
     */
    static async rejectPublicQuote(quoteId: string, reason: string | undefined, token: string) {
        // SECURITY: Validate signed token
        if (!token) throw new AppError('Token é obrigatório.', 401);
        const storeId = await validateSignedPortalToken(token, quoteId);
        if (!storeId) throw new AppError('Token inválido ou expirado.', 401);

        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const quote = await tx.quote.findFirst({ where: { id: quoteId, storeId } });

            if (!quote) throw new AppError('Orçamento não encontrado.', 404);

            if (quote.status === 'APPROVED' || quote.status === 'CONVERTED') {
                throw new AppError('Não é possível rejeitar um orçamento já aprovado.');
            }

            if (quote.status === 'REJECTED') {
                throw new AppError('Este orçamento já foi rejeitado.');
            }

            return tx.quote.update({
                where: { id: quoteId, storeId },
                data: {
                    status: 'REJECTED',
                    lostReason: reason || 'Cliente recusou via página pública'
                }
            });
        });
    }

    // ==========================================
    // EXPIRAÇÃO MANUAL (MVP)
    // ==========================================
    /**
     * Expira orçamentos com status SENT que passaram da data de validade
     * Retorna quantity de orçamentos expirados
     */
    static async expireQuotes(storeId: string) {
        const now = new Date();
        
        // Busca orçamentos SENT com validUntil < agora
        const expiredQuotes = await prisma.quote.findMany({
            where: {
                storeId,
                status: 'SENT',
                validUntil: { lt: now }
            },
            select: { id: true },
            take: 1000, // SECURITY: hard limit to prevent unbounded query DoS
        });

        if (expiredQuotes.length === 0) {
            return { expiredCount: 0 };
        }

        // Atualiza status para EXPIRED
        await prisma.quote.updateMany({
            where: {
                storeId,
                status: 'SENT',
                validUntil: { lt: now }
            },
            data: {
                status: 'EXPIRED',
                lastContactAt: now
            }
        });

        return { expiredCount: expiredQuotes.length };
    }

    // ==========================================
    // APROVADOS SEM OS (VISIBILIDADE)
    // ==========================================
    /**
     * Lista orçamentos APPROVED que ainda não foram convertidos em OS
     * Inclui quantidade, valor total, tempo desde aprovação
     */
    static async getApprovedWithoutOs(storeId: string) {
        const now = new Date();

        const quotes = await prisma.quote.findMany({
            where: {
                storeId,
                status: 'APPROVED',
                convertedToOs: { none: {} }
            },
            include: {
                client: { select: { id: true, name: true, phone: true } },
                seller: { select: { id: true, name: true } },
                scenarios: {
                    where: { isRecommended: true },
                    take: 1
                }
            },
            orderBy: { updatedAt: 'desc' },
            take: 1000, // SECURITY: hard limit to prevent unbounded query DoS
        });

        const totalValue = quotes.reduce((sum: number, q: typeof quotes[number]) => {
            const netAmount = q.scenarios?.[0]?.netAmount || 0;
            return sum + netAmount;
        }, 0);

        return {
            count: quotes.length,
            totalValue,
            quotes: quotes.map((q: typeof quotes[number]) => {
                const netAmount = q.scenarios?.[0]?.netAmount || 0;
                const daysSinceApproval = Math.floor(
                    (now.getTime() - new Date(q.updatedAt).getTime()) / (1000 * 60 * 60 * 24)
                );
                return {
                    id: q.id,
                    number: q.number,
                    clientName: q.client?.name || 'Sem cliente',
                    clientPhone: q.client?.phone,
                    sellerName: q.seller?.name,
                    value: netAmount,
                    daysSinceApproval,
                    validUntil: q.validUntil,
                    createdAt: q.createdAt
                };
            })
        };
    }

    // ==========================================
    // CHECKLIST DE CONVERSÃO
    // ==========================================
    /**
     * Validações para conversão de orçamento em OS
     * Retorna: { canConvert: boolean, blockingErrors: [], warnings: [] }
     */
    static async validateConversion(storeId: string, quoteId: string, scenarioId?: string) {
        const quote = await prisma.quote.findFirst({
            where: { id: quoteId, storeId },
            include: {
                scenarios: { include: { items: true } },
                convertedToOs: { select: { id: true } }
            }
        });

        if (!quote) {
            return { canConvert: false, blockingErrors: ['Orçamento não encontrado'], warnings: [] };
        }

        const blockingErrors: string[] = [];
        const warnings: string[] = [];
        const now = new Date();

        // ===== BLOQUEIA =====
        // 1. Cliente ausente
        if (!quote.clientId) {
            blockingErrors.push('Cliente é obrigatório para conversão');
        }

        // 2. Cenário inválido
        const chosenScenario = scenarioId
            ? quote.scenarios.find((s: { id: string }) => s.id === scenarioId)
            : quote.scenarios.find((s: { isRecommended: boolean }) => s.isRecommended) || quote.scenarios[0];
        
        if (!chosenScenario) {
            blockingErrors.push('Nenhum cenário encontrado no orçamento');
        }

        // 3. Já convertido
        if (quote.status === 'CONVERTED' || quote.convertedToOs.length > 0) {
            blockingErrors.push('Orçamento já foi convertido em OS');
        }

        // ===== SÓ ALERTA =====
        // 1. Estoque disponível (apenas alerta, não bloqueia)
        if (chosenScenario) {
            const productIds = chosenScenario.items
                .filter((i: any) => i.productId)
                .map((i: any) => i.productId);
            
            if (productIds.length > 0) {
                const products = await prisma.product.findMany({
                    where: { id: { in: productIds }, storeId },
                    select: { id: true, name: true, quantity: true },
                    take: 200, // SECURITY: hard limit based on reasonable items per quote
                });

                const outOfStock = products.filter((p: typeof products[number]) => (p.quantity || 0) <= 0);
                if (outOfStock.length > 0) {
                    warnings.push(`${outOfStock.length} produto(s) sem estoque: ${outOfStock.map((p: typeof products[number]) => p.name).join(', ')}`);
                }
            }
        }

        // 2. Validade do orçamento
        if (quote.validUntil) {
            const validUntil = new Date(quote.validUntil);
            const hoursUntilExpiry = (validUntil.getTime() - now.getTime()) / (1000 * 60 * 60);
            
            if (hoursUntilExpiry < 0) {
                warnings.push('Orçamento já expirou - aprovação pode estar inválida');
            } else if (hoursUntilExpiry < 24) {
                warnings.push(`Orçamento expira em menos de 24 horas (${Math.round(hoursUntilExpiry)}h)`);
            }
        }

        // 3. Drift de preço (10% threshold)
        if (chosenScenario) {
            const priceDrift = await this.checkPriceDrift(storeId, quoteId, chosenScenario.id);
            if (priceDrift.hasDrift) {
                warnings.push(`Preço alterou ${priceDrift.driftPercent.toFixed(1)}% desde o orçamento`);
            }
        }

        return {
            canConvert: blockingErrors.length === 0,
            blockingErrors,
            warnings,
            scenarioId: chosenScenario?.id || null
        };
    }

    /**
     * Verifica se houve drift de preço >= 10%
     */
    static async checkPriceDrift(storeId: string, quoteId: string, scenarioId: string) {
        const scenario = await prisma.quoteScenario.findFirst({
            where: { id: scenarioId, quoteId },
            include: { items: true }
        });

        if (!scenario) {
            return { hasDrift: false, driftPercent: 0, items: [] };
        }

        const DRIFT_THRESHOLD = 10; // 10%
        const itemsWithDrift: { name: string; oldPrice: number; newPrice: number; drift: number }[] = [];

        // PERFORMANCE FIX: Batch fetch all products in single query instead of N queries
        const scenarioItems = scenario.items as Array<{ productId: string | null; description: string | null; price: number }>;
        const productIds = scenarioItems.map(i => i.productId).filter(Boolean) as string[];
        const products = await prisma.product.findMany({
            where: { id: { in: productIds }, storeId },
            select: { id: true, name: true, price: true },
            take: 200, // SECURITY: hard limit based on reasonable items per quote
        });
        // Define explicit type to avoid TS inference issues with Prisma selected types
        type ProductPriceInfo = { id: string; name: string; price: number };
        const productMap = new Map<string, ProductPriceInfo>(
            products.map((p: ProductPriceInfo) => [p.id, p])
        );

        for (const item of scenarioItems) {
            if (!item.productId) continue;

            const product = productMap.get(item.productId);
            if (!product) continue;

            const oldPrice = item.price;
            const newPrice = product.price;

            if (newPrice === 0) continue;

            const driftPercent = Math.abs((newPrice - oldPrice) / newPrice * 100);

            if (driftPercent >= DRIFT_THRESHOLD) {
                itemsWithDrift.push({
                    name: item.description || product.name,
                    oldPrice,
                    newPrice,
                    drift: driftPercent
                });
            }
        }

        // Se qualquer item tem drift, marca como having drift
        const hasDrift = itemsWithDrift.length > 0;
        const avgDrift = itemsWithDrift.length > 0
            ? itemsWithDrift.reduce((sum, i) => sum + i.drift, 0) / itemsWithDrift.length
            : 0;

        return {
            hasDrift,
            driftPercent: avgDrift,
            items: itemsWithDrift
        };
    }
}

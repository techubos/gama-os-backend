import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import { Prisma } from '@prisma/client';
import { QuoteStatus } from '@prisma/client';
import { isValidLossReason } from '../crm/crm.constants.js';
// O enum do QuoteItemType será importado quando usado, ou ignorado caso a validação manual seja feita.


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

        const calculatedScenarios = await Promise.all(scenarios.map(async (scenario: any) => {
            let grossAmount = 0;
            let costAmount = 0;
            const globalDiscount = Number(scenario.discount) || 0; // Desconto na capa do cenário

            const items = Array.isArray(scenario.items) ? scenario.items : [];
            const processedItems = await Promise.all(items.map(async (item: any) => {
                let currentCostPrice = Number(item.costPrice) || 0;
                let currentPrice = Number(item.price) || 0;

                // Se houver productId atrelado, buscamos o preço de CUSTO real para evitar fraude na métrica
                if (item.productId) {
                    const product = await prisma.product.findFirst({
                        where: { id: item.productId, storeId }
                    });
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
        const quote = await prisma.quote.findFirst({ where: { id: quoteId, storeId } });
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

        return prisma.quote.update({
            where: { id: quoteId, storeId },
            data: {
                status,
                lostReason: newLostReason,
                lostAt: status === 'REJECTED' ? (quote.lostAt || new Date()) : quote.lostAt,
                lastContactAt: new Date() // Qualquer mudança de status conta como contato comercial
            }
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
        const quote = await prisma.quote.findFirst({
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

        return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // ✅ CORRIGIDO: Usar OSSequence via SequenceService (era TaskSequence — causa da dessincronização P2002)
            const { SequenceService } = await import('../../services/sequence.service.js');
            const osNumber = await SequenceService.getNextNumber(tx, storeId, 'OS');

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
        const start = startDate || new Date(now.getFullYear(), now.getMonth(), 1);
        const end = endDate || new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

        const quotes = await prisma.quote.findMany({
            where: {
                storeId,
                createdAt: { gte: start, lte: end }
            },
            take: 2000,
            include: {
                scenarios: { where: { isRecommended: true }, take: 1 },
                seller: { select: { id: true, name: true } }
            }
        });

        const total = quotes.length;
        const approved = quotes.filter((q: any) => q.status === 'APPROVED' || q.status === 'CONVERTED');
        const lost = quotes.filter((q: any) => q.status === 'REJECTED' || q.status === 'EXPIRED');
        const pending = quotes.filter((q: any) => ['DRAFT', 'SENT'].includes(q.status));

        const getNetAmount = (q: any) => q.scenarios?.[0]?.netAmount || 0;

        const totalQuoted = quotes.reduce((acc: number, q: any) => acc + getNetAmount(q), 0);
        const totalApproved = approved.reduce((acc: number, q: any) => acc + getNetAmount(q), 0);
        const totalLost = lost.reduce((acc: number, q: any) => acc + getNetAmount(q), 0);

        const conversionRate = total > 0 ? (approved.length / total) * 100 : 0;
        const avgTicket = total > 0 ? Math.round(totalQuoted / total) : 0;

        const approvedWithTime = approved.filter((q: any) => q.updatedAt && q.createdAt);
        const avgApprovalTime = approvedWithTime.length > 0
            ? approvedWithTime.reduce((acc: number, q: any) => {
                const diff = (q.updatedAt.getTime() - q.createdAt.getTime()) / (1000 * 60 * 60 * 24);
                return acc + diff;
            }, 0) / approvedWithTime.length
            : 0;

        const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
        const stalled = quotes.filter((q: any) =>
            ['DRAFT', 'SENT'].includes(q.status) &&
            q.createdAt < threeDaysAgo
        );

        const sellerStats = new Map<string, { name: string, total: number, converted: number }>();
        quotes.forEach((q: any) => {
            if (!q.seller) return;
            const curr = sellerStats.get(q.sellerId) || { name: q.seller.name, total: 0, converted: 0 };
            curr.total++;
            if (q.status === 'APPROVED' || q.status === 'CONVERTED') curr.converted++;
            sellerStats.set(q.sellerId, curr);
        });

        let topSeller = { name: '-', rate: 0 };
        sellerStats.forEach((stats) => {
            const rate = stats.total > 0 ? (stats.converted / stats.total) * 100 : 0;
            if (rate > topSeller.rate) {
                topSeller = { name: stats.name, rate };
            }
        });

        const lostReasons = lost
            .filter((q: any) => q.lostReason)
            .reduce((acc: any, q: any) => {
                const reason = q.lostReason || 'Não informado';
                acc[reason] = (acc[reason] || 0) + 1;
                return acc;
            }, {} as Record<string, number>);

        return {
            period: { start, end },
            totals: {
                quotes: total,
                approved: approved.length,
                lost: lost.length,
                pending: pending.length
            },
            values: {
                totalQuoted,
                totalApproved,
                totalLost,
                avgTicket
            },
            rates: {
                conversion: Math.round(conversionRate * 10) / 10,
                avgApprovalDays: Math.round(avgApprovalTime * 10) / 10
            },
            alerts: {
                stalledCount: stalled.length,
                stalledQuotes: stalled.slice(0, 10).map((q: any) => ({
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
     */
    static async getPipelineData(storeId: string) {
        const quotes = await prisma.quote.findMany({
            where: {
                storeId,
                status: { in: ['DRAFT', 'SENT', 'APPROVED', 'REJECTED'] }
            },
            take: 1000,
            include: {
                client: { select: { id: true, name: true, phone: true } },
                seller: { select: { id: true, name: true } },
                scenarios: { where: { isRecommended: true }, take: 1 }
            },
            orderBy: { createdAt: 'desc' }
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
                total: quotes.length,
                totalValue
            }
        };
    }

    /**
     * PUBLIC API - Busca orçamento para página pública (sem autenticação)
     */
    static async getPublicQuote(quoteId: string) {
        const quote = await prisma.quote.findUnique({
            where: { id: quoteId },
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
     */
    static async approvePublicQuote(quoteId: string, scenarioId?: string) {
        const quote = await prisma.quote.findUnique({
            where: { id: quoteId },
            include: { scenarios: true }
        });

        if (!quote) throw new AppError('Orçamento não encontrado.', 404);

        if (quote.status === 'APPROVED' || quote.status === 'CONVERTED') {
            throw new AppError('Este orçamento já foi aprovado.');
        }

        if (quote.status === 'REJECTED') {
            throw new AppError('Não é possível aprovar um orçamento rejeitado.');
        }

        // Verifica validade
        if (quote.validUntil && new Date(quote.validUntil) < new Date()) {
            throw new AppError('Este orçamento expirou e não pode mais ser aprovado.');
        }

        // Se scenarioId foi informado, marca o cenário como aprovado
        if (scenarioId) {
            const scenario = quote.scenarios.find((s: any) => s.id === scenarioId);
            if (!scenario) throw new AppError('Cenário não encontrado.');

            await prisma.quoteScenario.updateMany({
                where: { quoteId },
                data: { isRecommended: false }
            });
            await prisma.quoteScenario.update({
                where: { id: scenarioId },
                data: { isRecommended: true }
            });
        }

        return prisma.quote.update({
            where: { id: quoteId },
            data: {
                status: 'APPROVED'
            }
        });
    }

    /**
     * METRICS - Métricas avançadas para o módulo de métricas
     */
    static async getAdvancedMetrics(storeId: string, period: 'week' | 'month' | 'quarter' | 'year' = 'month') {
        const now = new Date();
        let startDate: Date;

        switch (period) {
            case 'week':
                startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                break;
            case 'quarter':
                startDate = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
                break;
            case 'year':
                startDate = new Date(now.getFullYear(), 0, 1);
                break;
            case 'month':
            default:
                startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        }

        const quotes = await prisma.quote.findMany({
            where: {
                storeId,
                createdAt: { gte: startDate }
            },
            take: 2000,
            include: {
                scenarios: { where: { isRecommended: true }, take: 1 },
                seller: { select: { id: true, name: true } }
            },
            orderBy: { createdAt: 'asc' }
        });

        const getNetAmount = (q: any) => q.scenarios?.[0]?.netAmount || 0;

        // Estatísticas gerais
        const total = quotes.length;
        const approved = quotes.filter((q: any) => q.status === 'APPROVED' || q.status === 'CONVERTED');
        const rejected = quotes.filter((q: any) => q.status === 'REJECTED');
        const expired = quotes.filter((q: any) => q.status === 'EXPIRED');
        const pending = quotes.filter((q: any) => ['DRAFT', 'SENT'].includes(q.status));

        const totalValue = quotes.reduce((acc: number, q: any) => acc + getNetAmount(q), 0);
        const approvedValue = approved.reduce((acc: number, q: any) => acc + getNetAmount(q), 0);
        const rejectedValue = rejected.reduce((acc: number, q: any) => acc + getNetAmount(q), 0);

        // Taxas
        const conversionRate = total > 0 ? (approved.length / total) * 100 : 0;
        const lossRate = total > 0 ? (rejected.length / total) * 100 : 0;
        const avgTicket = total > 0 ? Math.round(totalValue / total) : 0;

        // Tempo médio de aprovação
        const approvedWithTime = approved.filter((q: any) => q.updatedAt && q.createdAt);
        const avgApprovalTime = approvedWithTime.length > 0
            ? approvedWithTime.reduce((acc: number, q: any) => {
                const diff = (q.updatedAt.getTime() - q.createdAt.getTime()) / (1000 * 60 * 60 * 24);
                return acc + diff;
            }, 0) / approvedWithTime.length
            : 0;

        // Ranking de vendedores
        const sellerMap = new Map<string, { name: string, total: number, converted: number, value: number }>();
        quotes.forEach((q: any) => {
            if (!q.seller) return;
            const curr = sellerMap.get(q.sellerId) || { name: q.seller.name, total: 0, converted: 0, value: 0 };
            curr.total++;
            if (q.status === 'APPROVED' || q.status === 'CONVERTED') {
                curr.converted++;
                curr.value += getNetAmount(q);
            }
            sellerMap.set(q.sellerId, curr);
        });

        const sellerRanking = Array.from(sellerMap.entries())
            .map(([id, stats]) => ({
                id,
                name: stats.name,
                total: stats.total,
                converted: stats.converted,
                value: stats.value,
                conversionRate: stats.total > 0 ? Math.round((stats.converted / stats.total) * 100) : 0
            }))
            .sort((a, b) => b.conversionRate - a.conversionRate)
            .slice(0, 10);

        // Motivos de perda
        const lostReasons = rejected
            .reduce((acc: any, q: any) => {
                const reason = q.lostReason || 'Não informado';
                acc[reason] = (acc[reason] || 0) + 1;
                return acc;
            }, {} as Record<string, number>);

        const lostReasonsArray = Object.entries(lostReasons)
            .map(([reason, count]: [string, any]) => ({ reason, count, percentage: rejected.length > 0 ? Math.round((count / rejected.length) * 100) : 0 }))
            .sort((a: any, b: any) => b.count - a.count)
            .slice(0, 5);

        // Tendência por dia/semana
        const trendData: { date: string, total: number, approved: number, value: number }[] = [];
        const dateMap = new Map<string, { total: number, approved: number, value: number }>();

        quotes.forEach((q: any) => {
            const dateKey = new Date(q.createdAt).toISOString().split('T')[0];
            const curr = dateMap.get(dateKey) || { total: 0, approved: 0, value: 0 };
            curr.total++;
            if (q.status === 'APPROVED' || q.status === 'CONVERTED') {
                curr.approved++;
                curr.value += getNetAmount(q);
            }
            dateMap.set(dateKey, curr);
        });

        // Preencher dias sem dados
        const currentDate = new Date(startDate);
        while (currentDate <= now) {
            const dateKey = currentDate.toISOString().split('T')[0];
            const data = dateMap.get(dateKey) || { total: 0, approved: 0, value: 0 };
            trendData.push({ date: dateKey, ...data });
            currentDate.setDate(currentDate.getDate() + 1);
        }

        // Comparação com período anterior
        const periodDuration = now.getTime() - startDate.getTime();
        const previousStart = new Date(startDate.getTime() - periodDuration);
        const previousEnd = new Date(startDate.getTime() - 1);

        const previousQuotes = await prisma.quote.findMany({
            where: {
                storeId,
                createdAt: { gte: previousStart, lte: previousEnd }
            },
            include: { scenarios: { where: { isRecommended: true }, take: 1 } }
        });

        const previousTotal = previousQuotes.length;
        const previousApproved = previousQuotes.filter((q: any) => q.status === 'APPROVED' || q.status === 'CONVERTED').length;
        const previousValue = previousQuotes.reduce((acc: number, q: any) => acc + (q.scenarios?.[0]?.netAmount || 0), 0);
        const previousConversion = previousTotal > 0 ? (previousApproved / previousTotal) * 100 : 0;

        const comparison = {
            totalChange: previousTotal > 0 ? Math.round(((total - previousTotal) / previousTotal) * 100) : 0,
            valueChange: previousValue > 0 ? Math.round(((totalValue - previousValue) / previousValue) * 100) : 0,
            conversionChange: previousConversion > 0 ? Math.round(conversionRate - previousConversion) : 0
        };

        // Distribuição por status
        const statusDistribution = [
            { status: 'Rascunho', count: quotes.filter((q: any) => q.status === 'DRAFT').length, color: '#64748b' },
            { status: 'Enviado', count: quotes.filter((q: any) => q.status === 'SENT').length, color: '#3b82f6' },
            { status: 'Aprovado', count: approved.length, color: '#10b981' },
            { status: 'Rejeitado', count: rejected.length, color: '#ef4444' },
            { status: 'Expirado', count: expired.length, color: '#f59e0b' }
        ];

        return {
            period: { start: startDate, end: now, type: period },
            summary: {
                total,
                approved: approved.length,
                rejected: rejected.length,
                expired: expired.length,
                pending: pending.length,
                totalValue,
                approvedValue,
                rejectedValue
            },
            rates: {
                conversion: Math.round(conversionRate * 10) / 10,
                loss: Math.round(lossRate * 10) / 10,
                avgTicket,
                avgApprovalDays: Math.round(avgApprovalTime * 10) / 10
            },
            sellerRanking,
            lostReasons: lostReasonsArray,
            trend: trendData,
            comparison,
            statusDistribution
        };
    }

    /**
     * PUBLIC API - Rejeitar orçamento publicamente
     */
    static async rejectPublicQuote(quoteId: string, reason?: string) {
        const quote = await prisma.quote.findUnique({ where: { id: quoteId } });

        if (!quote) throw new AppError('Orçamento não encontrado.', 404);

        if (quote.status === 'APPROVED' || quote.status === 'CONVERTED') {
            throw new AppError('Não é possível rejeitar um orçamento já aprovado.');
        }

        if (quote.status === 'REJECTED') {
            throw new AppError('Este orçamento já foi rejeitado.');
        }

        return prisma.quote.update({
            where: { id: quoteId },
            data: {
                status: 'REJECTED',
                lostReason: reason || 'Cliente recusou via página pública'
            }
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
            select: { id: true }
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
            orderBy: { updatedAt: 'desc' }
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
                    where: { id: { in: productIds } },
                    select: { id: true, name: true, quantity: true }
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
        
        for (const item of scenario.items) {
            if (!item.productId) continue;

            const product = await prisma.product.findFirst({
                where: { id: item.productId, storeId }
            });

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

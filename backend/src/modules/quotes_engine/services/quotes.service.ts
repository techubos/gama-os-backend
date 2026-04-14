import { prisma } from '../../../config/database.js';
import { AppError } from '../../../utils/errors.js';
import { Prisma } from '@prisma/client';
import crypto from 'crypto';
import { env } from '../../../config/env.js';
import { ProductLoader } from '../utils/product-loader.js';
import { PricingEngine } from '../engines/pricing.engine.js';
import { ScenariosEngine } from '../engines/scenarios.engine.js';
import { ValidationEngine } from '../engines/validation.engine.js';
import { ConversionEngine } from '../engines/conversion.engine.js';
import { MetricsEngine } from '../engines/metrics.engine.js';
import { QuoteCreateInput, QuoteUpdateInput } from '../types/quotes.types.js';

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

export class QuotesService {
    /**
     * Listagem com paginação e filtros
     */
    static async list(storeId: string, filters: any) {
        const { page = 1, limit = 10, status, clientId, sellerId, startDate, endDate } = filters;
        const skip = (Number(page) - 1) * Number(limit);

        const where: any = { storeId };
        if (status) where.status = status;
        if (clientId) where.clientId = clientId;
        if (sellerId) where.sellerId = sellerId;
        if (startDate || endDate) {
            where.createdAt = {};
            if (startDate) where.createdAt.gte = new Date(startDate);
            if (endDate) where.createdAt.lte = new Date(endDate);
        }

        const [total, items] = await Promise.all([
            prisma.quote.count({ where }),
            prisma.quote.findMany({
                where: { ...where, storeId },
                skip,
                take: Math.min(Number(limit) || 10, 100), // SECURITY: cap at 100 to prevent DoS
                orderBy: { createdAt: 'desc' },
                include: {
                    client: { select: { name: true, phone: true } },
                    seller: { select: { name: true } },
                    scenarios: { where: { isRecommended: true }, take: 1 }
                }
            })
        ]);

        return {
            data: items,
            pagination: {
                total,
                page: Number(page),
                limit: Number(limit),
                totalPages: Math.ceil(total / Number(limit))
            }
        };
    }

    /**
     * Busca por ID completo
     */
    static async getById(storeId: string, id: string) {
        const quote = await prisma.quote.findUnique({
            where: { id, storeId },
            include: {
                client: true,
                seller: { select: { id: true, name: true } },
                scenarios: {
                    include: { items: true }
                }
            }
        });

        if (!quote) throw new AppError('Orçamento não encontrado.', 404, 'NOT_FOUND');
        return quote;
    }

    /**
     * MOTOR MATEMÁTICO (Preview) - Zero N+1
     */
    static async calculateEngine(storeId: string, body: { scenarios: any[] }) {
        const productIds = body.scenarios.flatMap(s => s.items.map((i: any) => i.productId)).filter(id => !!id);
        const productMap = await ProductLoader.loadAsMap(storeId, productIds);
        return PricingEngine.calculateAll(body.scenarios, productMap);
    }

    /**
     * CRIAR ORÇAMENTO
     */
    static async create(storeId: string, sellerId: string, data: QuoteCreateInput) {
        // SECURITY: Validate input limits to prevent DoS via unbounded arrays
        if (data.scenarios.length > 10) {
            throw new Error('Máximo de 10 cenários por orçamento');
        }
        for (const scenario of data.scenarios) {
            if (scenario.items.length > 100) {
                throw new Error('Máximo de 100 itens por cenário');
            }
        }

        // 1. Calcular tudo no backend antes de salvar
        const productIds = data.scenarios.flatMap((s: any) => s.items.map((i: any) => i.productId)).filter(id => !!id) as string[];
        const productMap = await ProductLoader.loadAsMap(storeId, productIds);
        const calculatedScenarios = PricingEngine.calculateAll(data.scenarios, productMap);

        // 2. Transação para salvar Cabeçalho + Cenários + Itens
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const sequence = await tx.quoteSequence.upsert({
                where: { storeId: storeId },
                update: { lastNumber: { increment: 1 } },
                create: { storeId, lastNumber: 1 }
            });

            const number = sequence.lastNumber;

            const quote = await tx.quote.create({
                data: {
                    storeId,
                    sellerId,
                    clientId: data.clientId,
                    number,
                    deviceBrand: data.deviceBrand,
                    deviceModel: data.deviceModel,
                    deviceImei: data.deviceImei,
                    issue: data.issue,
                    diagnosis: data.diagnosis,
                    notes: data.notes,
                    validUntil: data.validUntil
                        ? new Date(data.validUntil)
                        : data.validityDays
                            ? new Date(Date.now() + data.validityDays * 24 * 60 * 60 * 1000)
                            : null,
                    status: 'DRAFT'
                }
            });

            await ScenariosEngine.syncScenarios(tx, quote.id, storeId, calculatedScenarios);

            return quote;
        });
    }

    /**
     * ATUALIZAR ORÇAMENTO (Não destrutivo + Bloqueio)
     */
    static async update(storeId: string, id: string, data: QuoteUpdateInput) {
        // SECURITY: Validate input limits to prevent DoS via unbounded arrays
        if (data.scenarios.length > 10) {
            throw new Error('Máximo de 10 cenários por orçamento');
        }
        for (const scenario of data.scenarios) {
            if (scenario.items.length > 100) {
                throw new Error('Máximo de 100 itens por cenário');
            }
        }

        // 1. Buscar atual e validar bloqueio (captura version para locking)
        const currentQuote = await this.getById(storeId, id);
        ValidationEngine.checkConversionLock(currentQuote.status);
        const currentVersion = (currentQuote as any).version ?? 0;

        // 2. Recalcular
        const productIds = data.scenarios.flatMap((s: any) => s.items.map((i: any) => i.productId)).filter(id => !!id) as string[];
        const productMap = await ProductLoader.loadAsMap(storeId, productIds);
        const calculatedScenarios = PricingEngine.calculateAll(data.scenarios, productMap);

        // 3. Persistir com optimistic locking
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const quote = await tx.quote.update({
                where: { id, storeId, version: currentVersion }, // Optimistic lock: only succeeds if version matches
                data: {
                    clientId: data.clientId,
                    deviceBrand: data.deviceBrand,
                    deviceModel: data.deviceModel,
                    deviceImei: data.deviceImei,
                    issue: data.issue,
                    diagnosis: data.diagnosis,
                    notes: data.notes,
                    validUntil: data.validUntil
                        ? new Date(data.validUntil)
                        : data.validityDays
                            ? new Date(Date.now() + data.validityDays * 24 * 60 * 60 * 1000)
                            : null,
                    version: { increment: 1 }, // Always increment on successful update
                }
            });

            await ScenariosEngine.syncScenarios(tx, id, storeId, calculatedScenarios);
            return quote;
        });
    }

    /**
     * CONVERTER PARA OS (Com validação de drift)
     */
    static async convertToOrder(storeId: string, id: string, userId: string, scenarioId: string) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            return await ConversionEngine.convertToOrder(tx, storeId, id, userId, scenarioId);
        });
    }

    /**
     * MÉTRICAS E DASHBOARD (Direct DB Aggregations)
     */
    static async getDashboardStats(storeId: string, startDate?: Date, endDate?: Date) {
        const now = new Date();
        const start = startDate || new Date(now.getFullYear(), now.getMonth(), 1);
        const end = endDate || new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
        return MetricsEngine.getDashboardStats(storeId, start, end);
    }

    static async getPipelineData(storeId: string) {
        return MetricsEngine.getPipelineData(storeId);
    }

    /**
     * MÉTRICAS AVANÇADAS (Proxy ou Implementação)
     */
    static async getAdvancedMetrics(storeId: string, period: 'week' | 'month' | 'quarter' | 'year') {
        // Por simplicidade na refatoração, podemos usar o DashboardStats com o range do período
        // Ou manter a lógica complexa se for vital. Dado o objetivo de performance:
        const now = new Date();
        let startDate = new Date();
        if (period === 'week') startDate.setDate(now.getDate() - 7);
        else if (period === 'month') startDate.setMonth(now.getMonth() - 1);
        else if (period === 'quarter') startDate.setMonth(now.getMonth() - 3);
        else if (period === 'year') startDate.setFullYear(now.getFullYear() - 1);

        return MetricsEngine.getDashboardStats(storeId, startDate, now);
    }

    // Proxy para outros métodos que não mudaram de lógica base
    static async listSellers(storeId: string) {
        return prisma.user.findMany({
            where: { storeId, role: { in: ['OWNER', 'MANAGER', 'SELLER', 'TECHNICIAN', 'TECHNICIAN_SELLER'] as any[] } },
            select: { id: true, name: true },
            take: 100
        });
    }

    static async updateStatus(storeId: string, id: string, status: any, lostReason?: string) {
        return prisma.quote.update({
            where: { id, storeId },
            data: { status, lostReason, updatedAt: new Date() }
        });
    }

    static async delete(storeId: string, id: string) {
        // Verifica se pode deletar
        const quote = await this.getById(storeId, id);
        if (quote.status === 'CONVERTED') {
            throw new AppError('Não é possível excluir um orçamento já convertido em OS.', 400, 'DELETE_ERROR');
        }

        return prisma.quote.delete({ where: { id, storeId } });
    }

    // ========== PUBLIC API ==========

    static async getPublicQuote(id: string, token?: string) {
        // 1. Validate token/portal access BEFORE returning any data
        // CRITICAL SECURITY: Without proper validation, this is an IDOR vulnerability
        if (!token) {
            throw new AppError('Acesso não autorizado. Token de portal requerido.', 401);
        }

        // Verify token is valid and matches the quote being accessed
        // Token format should be validated (implementation depends on portal token structure)
        const portalTokenData = await this.validatePortalToken(token, id);
        if (!portalTokenData) {
            throw new AppError('Token inválido ou expirado.', 401);
        }

        // 2. Fetch quote with storeId context (IDOR FIX: verify storeId matches token)
        const quote = await prisma.quote.findFirst({
            where: { id, storeId: portalTokenData.storeId },
            include: {
                client: { select: { name: true, phone: true } },
                scenarios: {
                    include: { items: true },
                    orderBy: { isRecommended: 'desc' }
                }
            }
        });

        if (!quote) throw new AppError('Orçamento não encontrado.', 404);

        // --- HARDENING: Status & Expiration ---
        const forbiddenStatuses = ['DRAFT', 'CANCELLED', 'EXPIRED', 'REJECTED', 'CONVERTED'];
        if (forbiddenStatuses.includes(quote.status)) {
            throw new AppError('Este orçamento não está disponível para visualização.', 404); // Generic 404
        }

        if (quote.validUntil && new Date() > new Date(quote.validUntil)) {
            throw new AppError('Este orçamento expirou.', 404);
        }

        // --- HARDENING: Sanitization (Privacy) ---
        return {
            id: quote.id,
            number: quote.number,
            status: quote.status,
            deviceBrand: quote.deviceBrand,
            deviceModel: quote.deviceModel,
            issue: quote.issue,
            validUntil: quote.validUntil,
            createdAt: quote.createdAt,
            client: quote.client,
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
                    price: i.price
                    // costPrice, margin, product links NOT EXPOSED
                }))
            }))
            // diagnosis, internal notes, seller data, storeId NOT EXPOSED
        };
    }

    /**
     * Validates portal token for public quote access.
     * CRITICAL: Verifies HMAC-SHA256 signature to prevent token forgery.
     * Returns token data if valid, null if invalid.
     */
    static async validatePortalToken(token: string, quoteId: string): Promise<{ valid: boolean; storeId?: string } | null> {
        try {
            let decoded: { storeId?: string; quoteId?: string; exp?: number; sig?: string };
            try {
                decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
            } catch {
                // Token não é base64 JSON válido
                return null;
            }

            // Validate decoded token structure
            if (!decoded.storeId || !decoded.sig) return null;

            // CRITICAL: Verify HMAC signature to prevent token forgery
            const payload = JSON.stringify({ storeId: decoded.storeId, quoteId: decoded.quoteId, exp: decoded.exp });
            const expectedSig = crypto.createHmac('sha256', env.JWT_SECRET).update(payload).digest('hex');
            if (!crypto.timingSafeEqual(Buffer.from(decoded.sig), Buffer.from(expectedSig))) {
                return null; // Signature mismatch — token forged
            }

            // Check expiration if present
            if (decoded.exp && Date.now() > decoded.exp * 1000) {
                return null;
            }

            // Verify token is for this specific quote
            if (decoded.quoteId && decoded.quoteId !== quoteId) {
                return null;
            }

            return { valid: true, storeId: decoded.storeId };
        } catch {
            return null;
        }
    }

    static async approvePublicQuote(id: string, scenarioId: string, token: string) {
        // CRITICAL: Validate token to prevent unauthorized approval of any quote
        const tokenValidation = await QuotesService.validatePortalToken(token, id);
        if (!tokenValidation) {
            throw new AppError('Token inválido ou expirado. Acesse o link enviado por email.', 401);
        }

        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const rawResults = await tx.$queryRaw<any[]>`
                SELECT "storeId", "status", "validUntil" FROM "Quote"
                WHERE id = ${id} LIMIT 1
                FOR UPDATE
            `;

            if (rawResults.length === 0) throw new AppError('Orçamento não encontrado.', 404);
            const { storeId, status, validUntil } = rawResults[0];

            // Verify token storeId matches quote storeId
            if (tokenValidation.storeId && tokenValidation.storeId !== storeId) {
                throw new AppError('Token não é válido para este orçamento.', 403);
            }

            // Idempotency & Status Control
            if (status === 'APPROVED') return { success: true, alreadyDone: true };
            if (status !== 'SENT' && status !== 'OPEN') {
                throw new AppError('Este orçamento não pode mais ser aprovado.', 400);
            }

            // Expiration check
            if (validUntil && new Date() > new Date(validUntil)) {
                throw new AppError('Este orçamento expirou e não pode ser aprovado.', 400);
            }

            return await tx.quote.update({
                where: { id, storeId },
                data: { status: 'APPROVED', updatedAt: new Date() }
            });
        });
    }

    static async rejectPublicQuote(id: string, reason: string, token: string) {
        // CRITICAL: Validate token to prevent unauthorized rejection of any quote
        const tokenValidation = await QuotesService.validatePortalToken(token, id);
        if (!tokenValidation) {
            throw new AppError('Token inválido ou expirado. Acesse o link enviado por email.', 401);
        }

        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const rawResults = await tx.$queryRaw<any[]>`
                SELECT "storeId", "status" FROM "Quote"
                WHERE id = ${id} LIMIT 1
                FOR UPDATE
            `;

            if (rawResults.length === 0) throw new AppError('Orçamento não encontrado.', 404);
            const { storeId, status } = rawResults[0];

            // Verify token storeId matches quote storeId
            if (tokenValidation.storeId && tokenValidation.storeId !== storeId) {
                throw new AppError('Token não é válido para este orçamento.', 403);
            }

            // Idempotency & Status Control
            if (status === 'REJECTED') return { success: true, alreadyDone: true };
            if (status !== 'SENT' && status !== 'OPEN') {
                throw new AppError('Este orçamento não pode ser rejeitado neste status.', 400);
            }

            return await tx.quote.update({
                where: { id, storeId },
                data: {
                    status: 'REJECTED',
                    lostReason: reason || 'Recusado pelo cliente',
                    updatedAt: new Date()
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
        // SECURITY: Verify scenario belongs to this store via quote join
        const scenario = await prisma.quoteScenario.findFirst({
            where: { id: scenarioId, quoteId, quote: { storeId } }, // SECURITY: storeId via quote join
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

import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { PeriodService } from '../finances/period.service.js';
import { NotFoundError, AppError } from '../../utils/errors.js';
import { CreateSaleInput, ListSalesInput, CalculateSaleInput, ExportSalesInput } from './sale.schemas.js';
import { CardMachineService } from '../card-machines/card-machine.service.js';
import { FinancialEngine } from '../../services/financial-engine.js';
import { CommissionEngine } from '../../services/commission-engine.js';
import { AuditService } from '../../services/audit-service.js';
import { Prisma } from '@prisma/client';
import { EventBus, SystemEvents } from '../../events/event-bus.js';
import { DashboardService } from '../dashboard/dashboard.service.js';
import { CreationEngine } from '../warranty_engine/engines/creation.engine.js';
import { LifecycleEngine } from '../warranty_engine/engines/lifecycle.engine.js';

// Helper: início do dia em UTC (evita drift de timezone entre meses)
function startOfDayUTC(date: Date = new Date()): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

interface PdvMetrics {
    profit: number;
    margin: number;
    markup: number;
    paymentProgressPct: number;
}

export class SaleService {
    static async getNextNumber(tx: any, storeId: string): Promise<number> {
        const { SequenceService } = await import('../../services/sequence.service.js');
        return await SequenceService.getNextNumber(tx, storeId, 'SALE');
    }

    /**
     * Retorna o id da conta bancária padrão do tipo CASH da loja.
     * Essa conta rappresenta o caixa físico e é usada para vincular
     * transações financeiras automáticas de PDV, garantindo rastreabilidade.
     */
    static async getDefaultCashAccountId(storeId: string): Promise<string | null> {
        const account = await prisma.bankAccount.findFirst({
            where: { storeId, type: 'CASH', isActive: true },
            select: { id: true },
            orderBy: { createdAt: 'asc' },
        });
        return account?.id ?? null;
    }

    static async calculate(storeId: string, input: CalculateSaleInput & { sellerId?: string }) {
        try {
            // Verificar limite de desconto se houver vendedor atribuído
            if (input.sellerId && input.discount > 0) {
                const seller = await prisma.user.findFirst({
                    where: { id: input.sellerId, storeId },
                    select: { maxDiscount: true }
                });

                if (seller && seller.maxDiscount) {
                    // maxDiscount é armazenado como porcentagem (ex: 15.0 para 15%)
                    // Precisaremos do grossAmount para validar (calculado abaixo)
                }
            }

            const productIds = input.items.filter(i => !i.productId.startsWith('custom-')).map(i => i.productId);
            if (productIds.length > 100) {
                throw new AppError('Máximo de 100 produtos únicos por transação', 400, 'TOO_MANY_PRODUCTS');
            }
            const products = await prisma.product.findMany({
                where: { id: { in: productIds }, storeId },
                take: 100
            });

            const productMap = new Map(products.map((p: any) => [p.id, p]));

            // Totais basicos
            let grossAmount = 0;
            let totalCost = 0;
            const processedItems = [];

            let totalQty = 0;
            for (const item of input.items) {
                totalQty += item.quantity;
                const isCustom = item.productId?.startsWith('custom-');
                const product = isCustom ? null : (productMap.get(item.productId) as any);

                if (!isCustom && !product) throw new AppError(`Product ${item.productId} not found`);

                const itemCost = isCustom ? 0 : product!.costPrice;
                const itemSalePrice = isCustom ? null : product!.salePrice;
                const itemName = isCustom ? ((item as any).name || 'Produto Avulso') : product!.name;

                // ⚠️ SEGURANÇA FINANCEIRA CRÍTICA: Validar que o preço enviado corresponde ao preço real do produto
                // Um frontend malicioso pode enviar preços falsificados
                if (!isCustom && itemSalePrice !== undefined && itemSalePrice > 0) {
                    if (item.unitPrice !== itemSalePrice) {
                        throw new AppError(
                            `Preço inválido para "${itemName}": enviado ${item.unitPrice}, esperado ${itemSalePrice}. `
                            + `Contacte o administrador se o problema persistir.`,
                            400
                        );
                    }
                }

                const subtotal = item.unitPrice * item.quantity;
                const itemDiscountCents = FinancialEngine.calculateDiscount(subtotal, item.discount);
                const itemTotal = subtotal - itemDiscountCents;

                if (itemTotal < 0) throw new AppError(`Discount for ${itemName} higher than price`);

                grossAmount += subtotal;
                totalCost += (itemCost * item.quantity);

                processedItems.push({
                    ...item,
                    name: itemName,
                    subtotal,
                    total: itemTotal,
                });
            }

            const globalDiscountCents = input.discountValue !== undefined
                ? input.discountValue
                : FinancialEngine.calculateDiscount(grossAmount, input.discount);

            let totalToPay = grossAmount - globalDiscountCents;

            // Validar limite de desconto (porcentagem sobre o valor bruto)
            if (input.sellerId && input.discount > 0 && grossAmount > 0) {
                const seller = await prisma.user.findFirst({
                    where: { id: input.sellerId, storeId },
                    select: { maxDiscount: true }
                });

                if (seller && seller.maxDiscount !== null) {
                    if (input.discount > Number(seller.maxDiscount)) {
                        throw new AppError(`Desconto de ${input.discount.toFixed(1)}% excede o limite permitido para seu usuário (${Number(seller.maxDiscount).toFixed(1)}%).`, 403);
                    }
                }
            }

            // Descontar valor de Troca (Trade-in)
            if (input.tradeIn) {
                // CRITICAL: Validate tradeIn value cannot be negative
                if (typeof input.tradeIn.value !== 'number' || input.tradeIn.value < 0) {
                    throw new AppError(`tradeIn.value inválido: ${input.tradeIn?.value}. Deve ser >= 0.`, 400);
                }
                totalToPay -= input.tradeIn.value;
            }

            if (totalToPay < 0) totalToPay = 0; // Evitar total negativo

            // Pagamentos e Taxas
            let totalPaid = 0;
            let totalFees = 0;
            let totalNet = 0;
            const processedPayments = [];

            for (const payment of input.payments) {
                let feePercentage = 0;
                let fixedFee = 0;
                let machineData: { id: string; name: string; operator: string } | null = null;

                if (['CREDIT_CARD', 'DEBIT_CARD'].includes(payment.method) && payment.machineId) {
                    const machine = await CardMachineService.getById(storeId, payment.machineId);
                    fixedFee = machine.fixedFee;
                    machineData = { id: machine.id, name: machine.name, operator: machine.operator };

                    if (payment.method === 'DEBIT_CARD') {
                        feePercentage = Number(machine.debitFee);
                    } else {
                        const installmentFees = machine.installmentFees as Record<string, number>;
                        feePercentage = installmentFees[payment.installments.toString()] || Number(machine.credit1xFee);
                    }
                    if (machine.hasAutoAdvance) feePercentage += Number(machine.advanceFee);
                }

                const calculation = FinancialEngine.calculateCardFee({
                    amount: payment.amount,
                    feePercentage,
                    fixedFee,
                    passFee: payment.passFee || false
                });

                totalPaid += calculation.grossAmount;
                totalFees += calculation.feeAmount;
                totalNet += calculation.netAmount;

                processedPayments.push({
                    ...payment,
                    amount: calculation.grossAmount,
                    feeAmount: calculation.feeAmount,
                    netAmount: calculation.netAmount,
                    // Dados da máquina para rastreabilidade
                    _machineData: machineData,
                    _feePercentage: feePercentage
                });
            }

            // Se nao houver pagamentos ainda (preview de carrinho), totalNet é aproximado
            if (input.payments.length === 0) {
                totalNet = totalToPay;
            }

            // Cálculos de saldo (Zero cálculos no front!)
            const remaining = totalToPay > totalPaid ? totalToPay - totalPaid : 0;
            const change = totalPaid > totalToPay ? totalPaid - totalToPay : 0;

            const metrics: PdvMetrics = {
                profit: totalToPay - totalCost,
                margin: totalToPay > 0 ? Math.round(((totalToPay - totalCost) / totalToPay) * 100) : 0,
                markup: totalCost > 0 ? Math.round(((totalToPay - totalCost) / totalCost) * 100) : 0,
                paymentProgressPct: totalToPay > 0 ? Math.min(100, Math.round((totalPaid / totalToPay) * 100)) : 0
            };

            return {
                items: processedItems,
                payments: processedPayments,
                grossAmount,
                discount: input.discount, // Percentage
                discountAmountCents: globalDiscountCents,
                totalToPay,
                totalPaid,
                totalFees,
                totalNet, // Recebível real
                totalCost,
                totalQty,
                remaining,
                change,
                metrics
            };
        } catch (error) {
            logger.error("PDV CALCULATE ERROR FULL:", error);
            throw error;
        }
    }

    static async create(storeId: string, input: CreateSaleInput) {
        const todayUTC = startOfDayUTC();
        // 0. Blindagem de Fechamento Mensal (Lock de Escrita)
        await PeriodService.validatePeriodOpen(storeId, todayUTC);

        // --- BLINDAGEM DE INTEGRIDADE RELACIONAL (FORENSIC HARDENING) ---
        const { OwnershipHelper } = await import('../../utils/ownership.utils.js');
        await Promise.all([
            OwnershipHelper.validate('client', input.clientId, storeId),
            OwnershipHelper.validate('user', input.sellerId, storeId),
            OwnershipHelper.validate('cardMachine', 
                input.payments.map(p => p.machineId).filter(Boolean) as string[], 
                storeId
            ),
        ]);

        // 1. Calcular tudo usando a mesma lógica do preview
        const calculation = await this.calculate(storeId, {
            items: input.items,
            payments: input.payments,
            discount: input.discount,
            tradeIn: input.tradeIn,
            includeFees: true,
            sellerId: input.sellerId
        });

        // 2. Validar se o pagamento cobre o total
        if (calculation.totalPaid < calculation.totalToPay) {
            throw new AppError(`Pagamento insuficiente: Recebido ${calculation.totalPaid}, Necessário ${calculation.totalToPay}`);
        }

        // 2.5. Validar se há um caixa aberto para o operador (necessário para pagamentos)
        const currentRegister = await prisma.cashRegister.findFirst({
            where: { storeId, operatorId: input.sellerId, status: { in: ['OPEN', 'REOPENED'] } }
        });

        if (!currentRegister) {
            throw new AppError('Não há um caixa aberto para este operador. Abra o caixa primeiro.');
        }

        // 3. Buscar os IDs dos produtos reais (ignorando itens customizados)
        const productIds = input.items.filter(i => !i.productId?.startsWith('custom-')).map(i => i.productId);

        // Buscar a conta CASH padrão fora da transação para não impactá-la
        const defaultCashAccountId = await this.getDefaultCashAccountId(storeId);


        // Tudo validado, executar a transação do banco de dados (Estoque + Venda)

        const sale = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // ✅ ATOMIC: Idempotency check DENTRO da transação para prevenir race conditions
            if (input.idempotencyKey) {
                const existingSale = await tx.sale.findFirst({
                    where: {
                        storeId,
                        idempotencyKey: input.idempotencyKey,
                        status: 'COMPLETED'
                    }
                });
                if (existingSale) {
                    logger.info('IDEMPOTENCY_HIT: Venda já processada', {
                        storeId,
                        idempotencyKey: input.idempotencyKey,
                        existingSaleId: existingSale.id
                    });
                    // Retornar a venda existente em vez de criar duplicata
                    return existingSale;
                }
            }

            // ✅ ATOMIC: getNextNumber agora usa SaleSequence.upsert dentro da transaction
            const saleNumber = await this.getNextNumber(tx, storeId);

            // ✅ ATOMIC: Validar estoque DENTRO da transação com SELECT FOR UPDATE (via findUnique se possível ou manual)
            // Para garantir que ninguém venda o mesmo item entre o nosso select e o update
            const products = await tx.product.findMany({
                where: { id: { in: productIds }, storeId },
                take: 100
            });

            for (const item of input.items) {
                const isCustom = item.productId?.startsWith('custom-');
                if (isCustom) continue;

                const product = products.find((p: any) => p.id === item.productId) as any;
                if (!product) throw new AppError(`Produto ${item.productId} não encontrado no sistema.`);

                // REGRA MÁXIMA - AUDITORIA FORENSE: Se o produto não for OnDemand (serviço/software), 
                // bloqueamos a venda se não houver estoque físico, ignorando qualquer flag de 'allowNegative'.
                if (!product.isOnDemand) {
                    if (product.stock < item.quantity) {
                        throw new AppError(`Estoque insuficiente - BLOQUEIO FORENSE: ${product.name}. Disponível: ${product.stock}, Necessário: ${item.quantity}`);
                    }
                }
            }

            const productMap = new Map(products.map((p: any) => [p.id, p]));

            // 1. Criar a venda
            const createdSale = await tx.sale.create({
                data: {
                    storeId,
                    number: saleNumber,
                    clientId: input.clientId || null,
                    sellerId: input.sellerId,
                    type: input.saleType || (input.tradeIn ? 'MIXED' : 'PDV'),
                    items: calculation.items as any,
                    grossAmount: calculation.grossAmount,
                    discount: calculation.discountAmountCents, // Save cents to DB
                    netAmount: calculation.totalNet,
                    costAmount: calculation.totalCost,
                    status: 'COMPLETED',
                    notes: input.notes || null,
                    tradeIn: input.tradeIn as any,
                    idempotencyKey: input.idempotencyKey || null, // ⚠️ SEGURANÇA: Idempotency key
                }
            });

            // ✅ Registrar Trade-in como aparelho real (IMEI/Serial) quando existir
            if (input.tradeIn) {
                const tradeUnit = await tx.deviceUnit.create({
                    data: {
                        storeId,
                        brand: input.tradeIn.deviceBrand,
                        model: input.tradeIn.deviceModel,
                        imei: input.tradeIn.deviceImei || null,
                        condition: 'GOOD',
                        status: 'TRADE_IN',
                        costPrice: input.tradeIn.value,
                        salePrice: 0,
                    }
                });

                await tx.deviceTradeIn.create({
                    data: {
                        storeId,
                        deviceUnitId: tradeUnit.id,
                        clientId: input.clientId || null,
                        saleId: createdSale.id,
                        creditValue: input.tradeIn.value,
                        notes: input.notes || null,
                    }
                });
            }

            // ✅ CRIAÇÃO DE GARANTIAS PDV: Para cada item vendido com garantia
            // Auditoria Forense: Apenas cria se houver cliente vinculado
            if (createdSale.clientId) {
                for (const item of input.items) {
                    if (item.productId?.startsWith('custom-')) continue;
                    const product = productMap.get(item.productId) as any;
                    if (product && product.warrantyDays > 0) {
                        const startDate = new Date();
                        const endDate = new Date(startDate);
                        endDate.setDate(endDate.getDate() + product.warrantyDays);

                        await CreationEngine.create(storeId, {
                            type: 'PRODUCT',
                            clientId: createdSale.clientId,
                            saleId: createdSale.id,
                            productId: product.id,
                            description: `Garantia: ${product.name} (Venda PDV #${saleNumber})`,
                            startDate,
                            endDate,
                            notes: `Gerada automaticamente na venda PDV #${saleNumber}`
                        });
                    }
                }
            }

            // 2. Abater o estoque e registrar a movimentação
            for (const item of input.items) {
                const realId = item.productId;
                const isCustom = realId?.startsWith('custom-');
                if (isCustom) continue; // Não movimenta estoque para itens avulsos

                const product = productMap.get(realId)! as any;

                await tx.stockMovement.create({
                    data: {
                        storeId,
                        productId: realId,
                        type: 'SALE',
                        quantity: item.quantity,
                        costPrice: product.costPrice,
                        referenceId: createdSale.id,
                        reason: `Venda PDV #${saleNumber}`,
                        operatorId: input.sellerId
                    }
                });

                // ✅ ATOMIC DECREMENT: Synchronous during transaction for maximum integrity
                if (!product.isOnDemand) {
                    await tx.product.update({
                        where: { id: realId, storeId },
                        data: { stock: { decrement: item.quantity } }
                    });
                }
            }

            // 3. Registrar pagamentos no Caixa e no Financeiro
            for (const payment of calculation.payments) {
                // Registrar Movimentação de Caixa
                await tx.cashMovement.create({
                    data: {
                        storeId,
                        cashRegisterId: currentRegister.id,
                        type: 'IN',
                        amount: payment.amount,
                        method: payment.method,
                        reason: `Venda PDV #${saleNumber}`,
                        referenceId: createdSale.id,
                        operatorId: input.sellerId
                    }
                });

                // Registrar Transação Financeira (Contas a Receber PAGO)
                await tx.financialTransaction.create({
                    data: {
                        storeId,
                        type: 'IN',
                        status: 'PAID', // Venda de PDV nasce paga
                        amount: payment.netAmount || payment.amount, // Valor real que entra na empresa após taxas
                        originalAmount: payment.amount,
                        // ✅ UTC normalizado: evita drift de timezone entre meses
                        dueDate: todayUTC,
                        paidDate: todayUTC,
                        description: `Venda PDV #${saleNumber}`,
                        paymentMethod: payment.method,
                        saleId: createdSale.id,
                        // accountId: vincula à conta caixa padrão para rastreabilidade
                        accountId: defaultCashAccountId,
                        notes: `Fee: ${payment.feeAmount || 0}`,
                        // ============================
                        // Dados de Máquina de Cartão (rastreabilidade)
                        // ============================
                        machineId: (payment as any)._machineData?.id || null,
                        machineNameSnapshot: (payment as any)._machineData?.name || null,
                        operatorSnapshot: (payment as any)._machineData?.operator || null,
                        grossAmount: payment.amount,
                        feeAmount: payment.feeAmount || 0,
                        feePercentage: (payment as any)._feePercentage ? String((payment as any)._feePercentage) : null
                    }
                });
            }

            // 4. Gerar Comissões Automaticamente
            const profitAmount = calculation.totalNet - calculation.totalCost;
            await CommissionEngine.generate(tx as any, {
                storeId,
                userId: input.sellerId,
                module: 'pdv',
                saleId: createdSale.id,
                grossAmount: calculation.grossAmount,
                netAmount: calculation.totalNet,
                profitAmount: profitAmount
            });

            return createdSale;
        }, {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        });

        // 4. Disparar Evento Unificado Inter-módulos
        EventBus.emit(SystemEvents.SALE_CREATED, {
            storeId,
            saleId: sale.id,
            netAmount: calculation.totalNet,
            costAmount: calculation.totalCost,
            items: input.items,
            sellerId: input.sellerId
        });

        // Invalidate Dashboard Cache
        await DashboardService.invalidateCache(storeId);

        // ✅ LOG MVP: Venda finalizada
        logger.info('SALE_CREATED', {
            storeId,
            saleId: sale.id,
            saleNumber: sale.number,
            totalAmount: calculation.totalNet,
            sellerId: input.sellerId,
            clientId: input.clientId,
            timestamp: new Date().toISOString()
        });

        return sale;
    }

    /**
     * Estatísticas do dia atual para o PDV Status Bar.
     * Calculadas exclusivamente no backend via aggregate — zero cálculos no frontend.
     */
    static async getTodayStats(storeId: string) {
        const todayUTC = startOfDayUTC();
        const tomorrowUTC = new Date(todayUTC.getTime() + 24 * 60 * 60 * 1000);

        const agg = await prisma.sale.aggregate({
            where: {
                storeId,
                status: 'COMPLETED',
                createdAt: { gte: todayUTC, lt: tomorrowUTC },
            },
            _sum: { netAmount: true },
            _count: true,
        });

        const total = agg._sum.netAmount ?? 0;
        const count = agg._count;
        const ticketMedio = count > 0 ? Math.round(total / count) : 0;

        return { count, total, ticketMedio };
    }

    static async list(storeId: string, input: ListSalesInput) {
        const { page, limit, startDate, endDate, status, sellerId, type, search, sortBy, sortOrder, paymentMethod, minAmount, maxAmount } = input;
        const skip = (page - 1) * limit;

        const where: Prisma.SaleWhereInput = { storeId };

        if (status !== 'all') {
            where.status = status;
        }

        if (sellerId) {
            where.sellerId = sellerId;
        }

        if (type) {
            where.type = type;
        }

        if (search) {
            const maybeNumber = Number(search);
            where.OR = [
                ...(Number.isFinite(maybeNumber) ? [{ number: maybeNumber }] : []),
                { client: { name: { contains: search, mode: 'insensitive' } } },
            ];
        }

        if (paymentMethod) {
            const paymentSales = await prisma.financialTransaction.findMany({
                where: { storeId, saleId: { not: null }, paymentMethod },
                select: { saleId: true },
                distinct: ['saleId']
            });
            const saleIds = paymentSales.map((p: { saleId: string | null }) => p.saleId!).filter(Boolean);
            where.id = { in: saleIds };
        }

        if (minAmount !== undefined || maxAmount !== undefined) {
            where.netAmount = {};
            if (minAmount !== undefined) (where.netAmount as any).gte = minAmount;
            if (maxAmount !== undefined) (where.netAmount as any).lte = maxAmount;
        }

        if (startDate || endDate) {
            where.createdAt = {};
            if (startDate) where.createdAt.gte = new Date(startDate);
            if (endDate) where.createdAt.lte = new Date(endDate);
        }

        const [sales, total] = await Promise.all([
            prisma.sale.findMany({
                where: { storeId, ...where },
                skip,
                take: limit,
                orderBy: { [sortBy || 'createdAt']: sortOrder || 'desc' },
                include: {
                    client: { select: { id: true, name: true, cpfCnpj: true } }
                }
            }),
            prisma.sale.count({ where })
        ]);

        // CORRIGE MÉDIO 14: Usa 'items' em vez de 'data' para evitar tripla nestagem
        // Anterior: { data: sales, pagination: {...} } → controller fazia { success: true, data: { data: sales } }
        // Agora: { items: sales, pagination: {...} } → controller faz { success: true, items: sales, pagination: {...} }
        return {
            items: sales,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
    }

    static async exportList(storeId: string, input: ExportSalesInput) {
        const { startDate, endDate, status, sellerId, type, search, sortBy, sortOrder, paymentMethod, ids, limit, minAmount, maxAmount, page } = input;
        const effectiveLimit = Math.min(limit || 200, 500);
        const skip = ((page || 1) - 1) * effectiveLimit;

        const where: Prisma.SaleWhereInput = { storeId };

        if (ids) {
            const idList = String(ids)
                .split(',')
                .map((id: string) => id.trim())
                .filter(Boolean);
            if (idList.length > 0) {
                where.id = { in: idList };
            }
        }

        if (status && status !== 'all') {
            where.status = status;
        }

        if (sellerId) {
            where.sellerId = sellerId;
        }

        if (type) {
            where.type = type;
        }

        if (search) {
            const maybeNumber = Number(search);
            where.OR = [
                ...(Number.isFinite(maybeNumber) ? [{ number: maybeNumber }] : []),
                { client: { name: { contains: search, mode: 'insensitive' } } },
            ];
        }

        if (paymentMethod) {
            const paymentSales = await prisma.financialTransaction.findMany({
                where: { storeId, saleId: { not: null }, paymentMethod },
                select: { saleId: true },
                distinct: ['saleId'],
                take: 1000, // SECURITY: hard limit to prevent unbounded result set
            });
            const saleIds = paymentSales.map((p: { saleId: string | null }) => p.saleId!).filter(Boolean);
            where.id = { in: saleIds };
        }

        if (minAmount !== undefined || maxAmount !== undefined) {
            where.netAmount = {};
            if (minAmount !== undefined) (where.netAmount as any).gte = Number(minAmount);
            if (maxAmount !== undefined) (where.netAmount as any).lte = Number(maxAmount);
        }

        if (startDate || endDate) {
            where.createdAt = {};
            if (startDate) where.createdAt.gte = new Date(startDate);
            if (endDate) where.createdAt.lte = new Date(endDate);
        }

        return prisma.sale.findMany({
            where,
            skip,
            take: effectiveLimit,
            orderBy: { [sortBy || 'createdAt']: sortOrder || 'desc' },
            include: {
                client: { select: { id: true, name: true, cpfCnpj: true } }
            }
        });
    }

    static async getById(storeId: string, saleId: string) {
        // PERFORMANCE FIX: Fetch sale first, then parallelize all dependent queries
        const sale = await prisma.sale.findFirst({
            where: { id: saleId, storeId },
            include: {
                client: true,
                store: true,
                seller: { select: { id: true, name: true } },
            }
        });

        if (!sale) throw new NotFoundError('Venda');

        // PERFORMANCE FIX: Run deviceUnit, payments, and tradeIn queries in PARALLEL
        const items = (sale.items as any[]) || [];
        const deviceItem = items.find((item: any) => item.deviceUnitId);

        const [deviceUnit, payments, tradeIn] = await Promise.all([
            deviceItem?.deviceUnitId
                ? prisma.deviceUnit.findFirst({ where: { id: deviceItem.deviceUnitId, storeId } })
                : Promise.resolve(null),
            prisma.financialTransaction.findMany({
                where: { storeId, saleId: sale.id },
                orderBy: { createdAt: 'asc' },
                take: 500, // SECURITY: hard limit per sale (reasonable max for payment history)
                select: {
                    id: true,
                    paymentMethod: true,
                    amount: true,
                    feeAmount: true,
                    grossAmount: true,
                    createdAt: true,
                }
            }),
            prisma.deviceTradeIn.findFirst({
                where: { storeId, saleId: sale.id },
                include: { deviceUnit: true }
            }),
        ]);

        const totalFees = payments.reduce((sum: number, p: typeof payments[number]) => sum + Number(p.feeAmount || 0), 0);
        const profit = Number(sale.netAmount || 0) - Number(sale.costAmount || 0);
        const marginPct = sale.netAmount ? Math.round((profit / Number(sale.netAmount)) * 100) : 0;

        return {
            ...sale,
            items,
            deviceUnit,
            payments,
            tradeIn,
            totalFees,
            profit,
            marginPct,
        };
    }

}

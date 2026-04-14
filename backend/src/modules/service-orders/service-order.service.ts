// service-order.service.ts - FACADE
// This file is now a facade that re-exports from the new modular services.
// All business logic has been moved to focused service files.

import { prisma } from '../../config/database.js';
import { PeriodService } from '../finances/period.service.js';
import { NotFoundError, AppError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';
import {
    CreateServiceOrderInput,
    UpdateServiceOrderInput,
    UpdateStatusInput,
    CreatePaymentInput,
    ListServiceOrdersInput,
    CalculateServiceOrderInput,
    CalculatePaymentInput,
} from './service-order.schemas.js';
import { CommissionEngine } from '../../services/commission-engine.js';
import { FinancialEngine } from '../../services/financial-engine.js';
import { Prisma, OSStatus, UserRole, PaymentStatus, PrismaClient } from '@prisma/client';
import { CardMachineService } from '../card-machines/card-machine.service.js';
import { AuditService } from '../../services/audit-service.js';
import { CreationEngine } from '../warranty_engine/engines/creation.engine.js';
import { LifecycleEngine } from '../warranty_engine/engines/lifecycle.engine.js';
import { EventBus, SystemEvents } from '../../events/event-bus.js';
import { DashboardService } from '../dashboard/dashboard.service.js';
import { cacheService } from '../../services/cache.service.js';
import { isValidLossReason } from '../crm/crm.constants.js';

// Re-exports for backward compatibility during migration
export { ServiceOrderListService } from './service-order-list.service.js';
export { ServiceOrderCalculationService } from './service-order-calculation.service.js';
export { ServiceOrderReadService } from './service-order-read.service.js';

// Import new services for delegation
import { ServiceOrderListService } from './service-order-list.service.js';
import { ServiceOrderCalculationService } from './service-order-calculation.service.js';
import { ServiceOrderReadService } from './service-order-read.service.js';

// Helper: início do dia em UTC (evita drift de timezone entre meses)
function startOfDayUTC(date: Date = new Date()): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export const ServiceOrderService = {
    // ==========================================
    // DELEGATED TO ServiceOrderCalculationService
    // ==========================================
    getNextNumber: ServiceOrderCalculationService.getNextNumber,
    calculate: ServiceOrderCalculationService.calculate,
    calculatePayment: ServiceOrderCalculationService.calculatePayment,

    // ==========================================
    // DELEGATED TO ServiceOrderListService
    // ==========================================
    list: ServiceOrderListService.list,
    getOperationalMetrics: ServiceOrderListService.getOperationalMetrics,
    updateKanbanStatus: ServiceOrderListService.updateKanbanStatus,

    // ==========================================
    // DELEGATED TO ServiceOrderReadService
    // ==========================================
    getById: ServiceOrderReadService.getById,
    getByPublicToken: ServiceOrderReadService.getByPublicToken,
    getByPortalToken: ServiceOrderReadService.getByPortalToken,

    // ==========================================
    // CORE METHODS (remain in this file)
    // ==========================================
    create: async function(storeId: string, userId: string, input: CreateServiceOrderInput) {
        // Verificar que o cliente pertence à loja
        const client = await prisma.client.findFirst({
            where: { id: input.clientId, storeId, deletedAt: null },
        });
        if (!client) {
            throw new NotFoundError('Client');
        }

        // Verificar técnico se fornecido
        if (input.technicianId) {
            const tech = await prisma.user.findFirst({
                where: { id: input.technicianId, storeId },
            });
            if (!tech) {
                throw new NotFoundError('Technician');
            }
        }

        // Calcular total (TUDO NO BACKEND — REGRA ABSOLUTA)
        const items = (input as any).serviceItems || [];

        // VALIDAÇÃO DE PREÇO DE ITEMS PERSONALIZADOS (CRÍTICO)
        // Items sem productId (custom services) devem ter preço válido
        const customItems = items.filter((item: any) => !item.productId);
        for (const item of customItems) {
            if (typeof item.price !== 'number' || item.price < 0) {
                throw new AppError(`Item personalizado "${item.name}" tem preço inválido: ${item.price}. Preço deve ser >= 0.`);
            }
            if (item.price === 0 && !input.laborCost && !input.partsCost) {
                // Se todos os items tem price=0 e não há custos de mão de obra/peças, a OS seria gratuita
                // Mas se há custos, aceitamos price=0 como "serviço incluso"
            }
        }

        let serviceItemsTotal = 0;
        if (items.length > 0) {
            serviceItemsTotal = items.reduce((sum: number, item: any) => {
                return sum + (item.price * (item.quantity || 1));
            }, 0);
        }

        const grossAmount = items.length > 0
            ? serviceItemsTotal + input.additionalCost
            : input.laborCost + input.partsCost + input.additionalCost;
        const totalAmount = grossAmount - input.discount;

        await PeriodService.validatePeriodOpen(storeId, new Date());

        // VALIDAÇÃO DE ESTOQUE
        const itemsWithProducts = (input as any).serviceItems?.filter((item: any) => item.productId) || [];
        if (itemsWithProducts.length > 0) {
            const { ProductService } = await import('../products/product.service.js');
            const validation = await ProductService.validateProductsForOs(
                storeId,
                itemsWithProducts.map((item: any) => ({
                    productId: item.productId,
                    quantity: item.quantity || 1,
                }))
            );

            if (validation.blocked.length > 0) {
                const blockedMessages = validation.blocked.map(b => b.message).join('; ');
                throw new AppError(`Produtos bloqueados: ${blockedMessages}`, 400);
            }
        }

        // Validar limite de desconto
        if (input.discount > 0 && grossAmount > 0) {
            const creator = await prisma.user.findFirst({
                where: { id: userId, storeId },
                select: { maxDiscount: true }
            });

            if (creator && creator.maxDiscount !== null) {
                const discountPercentage = (input.discount / grossAmount) * 100;
                if (discountPercentage > Number(creator.maxDiscount)) {
                    throw new AppError(`Desconto de ${discountPercentage.toFixed(1)}% excede o seu limite permitido (${Number(creator.maxDiscount).toFixed(1)}%).`, 403);
                }
            }
        }

        // ATOMIC: Tudo dentro de transação
        const serviceOrder = await prisma.$transaction(async (tx: any) => {
            const productIdsFromItems = items
                .filter((item: any) => item.productId)
                .map((item: any) => item.productId);

            const productsForStock = productIdsFromItems.length > 0
                ? await tx.product.findMany({
                    where: { id: { in: productIdsFromItems }, storeId },
                })
                : [];

            const productMap = new Map<string, { salePrice: number }>(
                productsForStock.map((p: any) => [p.id, p as { salePrice: number }])
            );

            // VALIDAR PREÇOS contra product.salePrice (anti-manipulação)
            for (const item of items) {
                if (item.productId) {
                    const product = productMap.get(item.productId);
                    if (!product) {
                        throw new AppError(`Produto ${item.productId} não encontrado`, 400);
                    }
                    if (item.price !== product.salePrice) {
                        throw new AppError(`Price manipulation detected for product ${item.productId}. Expected ${product.salePrice}, got ${item.price}`, 400);
                    }
                }
            }

            // Gerar número da OS
            const osNumber = await ServiceOrderCalculationService.getNextNumber(tx, storeId);

            const createdOrder = await tx.serviceOrder.create({
                data: {
                    storeId,
                    clientId: input.clientId,
                    technicianId: input.technicianId || null,
                    osNumber,
                    priority: input.priority,
                    deviceBrand: input.deviceBrand || null,
                    deviceModel: input.deviceModel || null,
                    deviceImei: input.deviceImei || null,
                    deviceColor: input.deviceColor || null,
                    deviceStorage: input.deviceStorage || null,
                    devicePassword: input.devicePassword,
                    deviceCondition: input.deviceCondition || null,
                    deviceSerialNumber: (input as any).deviceSerialNumber || null,
                    accessories: (input as any).accessories || [],
                    unlockPattern: (input as any).unlockPattern || null,
                    reportedIssue: input.reportedIssue || null,
                    checklist: input.checklist || [],
                    laborCost: input.laborCost,
                    partsCost: input.partsCost,
                    discount: input.discount,
                    additionalCost: input.additionalCost,
                    totalAmount: Math.max(0, totalAmount),
                    warrantyDays: input.warrantyDays,
                    internalNotes: input.internalNotes || null,
                    estimatedDate: input.estimatedDate ? new Date(input.estimatedDate) : null,
                    ...(items.length > 0 ? {
                        serviceItems: {
                            createMany: {
                                data: items.map((item: any) => ({
                                    storeId,
                                    name: item.name,
                                    price: item.price,
                                    costPrice: item.costPrice || 0,
                                    warrantyDays: item.warrantyDays || 0,
                                    productId: item.productId || null,
                                    quantity: item.quantity || 1,
                                })),
                            },
                        },
                    } : {}),
                    statusHistory: {
                        create: {
                            storeId,
                            fromStatus: null,
                            toStatus: 'OPEN',
                            changedBy: userId,
                            notes: 'OS criada',
                        },
                    },
                },
                include: {
                    client: { select: { id: true, name: true, phone: true } },
                    technician: { select: { id: true, name: true } },
                    serviceItems: true,
                },
            });

            // Decrementar estoque
            for (const item of items) {
                if (item.productId) {
                    const product = productMap.get(item.productId);
                    if (product) {
                        const qty = item.quantity || 1;

                        if (!(product as any).isOnDemand) {
                            if ((product as any).stock < qty && !(product as any).allowNegative) {
                                throw new AppError(`Estoque insuficiente - BLOQUEIO FORENSE (OS): ${(product as any).name}. Disponível: ${(product as any).stock}, Necessário: ${qty}`);
                            }
                        }

                        await tx.stockMovement.create({
                            data: {
                                storeId,
                                productId: item.productId,
                                type: 'OS',
                                quantity: qty,
                                costPrice: (product as any).costPrice,
                                referenceId: createdOrder.id,
                                reason: `Peça utilizada na OS #${osNumber}`,
                                operatorId: userId,
                            },
                        });

                        await tx.product.update({
                            where: { id: item.productId, storeId },
                            data: { stock: { decrement: qty } },
                        });
                    }
                }
            }

            return createdOrder;
        }, {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        });

        logger.info('Service order created', {
            storeId,
            osNumber: serviceOrder.osNumber,
            serviceOrderId: serviceOrder.id,
        });

        EventBus.emit(SystemEvents.SERVICE_ORDER_CREATED, {
            storeId,
            userId,
            osId: serviceOrder.id
        });

        await DashboardService.invalidateCache(storeId);

        return serviceOrder;
    },

    update: async function(storeId: string, id: string, userId: string, input: UpdateServiceOrderInput) {
        const existing = await prisma.serviceOrder.findFirst({
            where: { id, storeId },
        });

        if (!existing) {
            throw new NotFoundError('Service Order');
        }

        await PeriodService.validatePeriodOpen(storeId, existing.createdAt);

        const { OwnershipHelper } = await import('../../utils/ownership.utils.js');
        const serviceItems = input.serviceItems as any;
        const newItems = serviceItems?.create || (Array.isArray(serviceItems) ? serviceItems : []);
        const productIds = newItems.map((i: any) => i.productId).filter(Boolean) as string[];

        await Promise.all([
            OwnershipHelper.validate('user', input.technicianId, storeId),
            OwnershipHelper.validate('product', productIds, storeId),
        ]);

        const order = await prisma.$transaction(async (tx: any) => {
            const laborCost = input.laborCost ?? existing.laborCost;
            const partsCost = input.partsCost ?? existing.partsCost;
            const discount = input.discount ?? existing.discount;
            const additionalCost = input.additionalCost ?? existing.additionalCost;

            const grossAmount = laborCost + partsCost + additionalCost;
            const totalAmount = Math.max(0, grossAmount - discount);

            const currentItems = await tx.serviceItem.findMany({
                where: { serviceOrderId: id, serviceOrder: { storeId } },
                take: 100
            });

            if (input.serviceItems) {
                const si = input.serviceItems as any;
                const newItemsList = Array.isArray(si) ? si : (si.create || si.createMany?.data || []);

                const currentProductMap = new Map();
                currentItems.forEach((item: any) => {
                    if (item.productId) {
                        currentProductMap.set(item.productId, (currentProductMap.get(item.productId) || 0) + item.quantity);
                    }
                });

                const newProductMap = new Map();
                newItemsList.forEach((item: any) => {
                    if (item.productId) {
                        newProductMap.set(item.productId, (newProductMap.get(item.productId) || 0) + (item.quantity || 1));
                    }
                });

                // Fetch all products for price validation
                const allProductIds = [...new Set(newItemsList.filter((i: any) => i.productId).map((i: any) => i.productId))];
                const productsForPriceValidation = allProductIds.length > 0
                    ? await tx.product.findMany({ where: { id: { in: allProductIds }, storeId } })
                    : [];
                const priceValidationMap = new Map<string, { salePrice: number }>(
                    productsForPriceValidation.map((p: any) => [p.id, p as { salePrice: number }])
                );

                // VALIDAR PREÇOS contra product.salePrice (anti-manipulação)
                for (const item of newItemsList) {
                    if (item.productId) {
                        const product = priceValidationMap.get(item.productId);
                        if (!product) {
                            throw new AppError(`Produto ${item.productId} não encontrado`, 400);
                        }
                        if (item.price !== product.salePrice) {
                            throw new AppError(`Price manipulation detected for product ${item.productId}. Expected ${product.salePrice}, got ${item.price}`, 400);
                        }
                    }
                }

                for (const [productId, quantity] of currentProductMap.entries()) {
                    const newQty = newProductMap.get(productId) || 0;
                    if (newQty < quantity) {
                        const restoreQty = quantity - newQty;
                        const product = await tx.product.findFirst({ where: { id: productId, storeId } });

                        if (product) {
                            await tx.stockMovement.create({
                                data: {
                                    storeId,
                                    productId,
                                    type: 'ENTRY',
                                    quantity: restoreQty,
                                    costPrice: product.costPrice,
                                    referenceId: id,
                                    reason: `Restauro de Peça (Item removido/reduzido na OS #${existing.osNumber})`,
                                    operatorId: userId
                                }
                            });
                            await tx.product.update({
                                where: { id: productId, storeId },
                                data: { stock: { increment: restoreQty } }
                            });
                        }
                    }
                }

                for (const [productId, quantity] of newProductMap.entries()) {
                    const oldQty = currentProductMap.get(productId) || 0;
                    if (quantity > oldQty) {
                        const neededQty = quantity - oldQty;
                        const product = await tx.product.findFirst({ where: { id: productId, storeId } });

                        if (product) {
                            if (!product.isOnDemand && product.stock < neededQty && !product.allowNegative) {
                                throw new AppError(`Estoque insuficiente: ${product.name}. Necessário: ${neededQty}, Disponível: ${product.stock}`);
                            }

                            await tx.stockMovement.create({
                                data: {
                                    storeId,
                                    productId,
                                    type: 'OS',
                                    quantity: neededQty,
                                    costPrice: product.costPrice,
                                    referenceId: id,
                                    reason: `Peça utilizada (Item adicionado/aumentado na OS #${existing.osNumber})`,
                                    operatorId: userId
                                }
                            });
                            await tx.product.update({
                                where: { id: productId, storeId },
                                data: { stock: { decrement: neededQty } }
                            });
                        }
                    }
                }

                await tx.serviceItem.deleteMany({ where: { serviceOrderId: id, storeId } });
            }

            return await tx.serviceOrder.update({
                where: { id, storeId },
                data: {
                    ...input,
                    totalAmount,
                    estimatedDate: input.estimatedDate ? new Date(input.estimatedDate) : undefined,
                    checklist: input.checklist ?? undefined,
                    serviceItems: input.serviceItems ? {
                        createMany: {
                            data: (Array.isArray(input.serviceItems) ? input.serviceItems : (input.serviceItems as any).create || []).map((item: any) => ({
                                storeId,
                                name: item.name,
                                price: item.price,
                                costPrice: item.costPrice || 0,
                                quantity: item.quantity || 1,
                                productId: item.productId || null,
                                warrantyDays: item.warrantyDays || 0
                            }))
                        }
                    } : undefined
                },
                include: {
                    client: { select: { id: true, name: true, phone: true } },
                    technician: { select: { id: true, name: true } },
                },
            });
        }, {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        });

        await AuditService.log({
            storeId,
            userId,
            module: 'SERVICE_ORDER',
            action: 'UPDATE_OS',
            recordId: id,
            recordType: 'ServiceOrder',
            previousData: existing,
            newData: order,
            financialImpactCents: Number(order.totalAmount),
            riskLevel: input.discount && input.discount > existing.discount ? 'MEDIUM' : 'LOW'
        });

        await DashboardService.invalidateCache(storeId);

        return order;
    },

    updateStatus: async function(storeId: string, id: string, userId: string, input: UpdateStatusInput) {
        // Capture data INSIDE transaction for post-transaction operations
        let postTxData = { status: '', osNumber: '', totalAmount: 0 };

        const order = await prisma.$transaction(async (tx: any) => {
            // CRITICAL: Re-fetch inside transaction with FOR UPDATE lock
            // This prevents race conditions where status changes between our check and update
            const existing = await tx.serviceOrder.findFirst({
                where: { id, storeId },
                include: { serviceItems: true }
            });

            if (!existing) {
                throw new NotFoundError('Service Order');
            }

            // CRITICAL: Acquire row-level lock to prevent race conditions
            // Ensures serialized access to this service order during status updates
            // NOTE: storeId must be in WHERE to prevent IDOR — lock must be tenant-scoped
            await tx.$executeRaw`SELECT 1 FROM service_orders WHERE id = ${id} AND "storeId" = ${storeId} FOR UPDATE`;

            // Capture for post-transaction use
            postTxData = {
                status: existing.status,
                osNumber: existing.osNumber,
                totalAmount: existing.totalAmount
            };

            await PeriodService.validatePeriodOpen(storeId, existing.createdAt);

            // CRITICAL: Validate status transition INSIDE the transaction
            // Complete state machine covering all 9 OS statuses
            // Any status -> CANCELLED is always allowed
            const validTransitions: Record<string, string[]> = {
                'OPEN': ['IN_ANALYSIS', 'IN_REPAIR', 'WAITING_APPROVAL', 'WAITING_PART', 'QUALITY_CHECK', 'WAITING_PICKUP', 'CANCELLED'],
                'IN_ANALYSIS': ['WAITING_APPROVAL', 'IN_REPAIR', 'CANCELLED'],
                'WAITING_APPROVAL': ['IN_REPAIR', 'CANCELLED'],
                'IN_REPAIR': ['WAITING_PART', 'QUALITY_CHECK', 'WAITING_PICKUP', 'CANCELLED'],
                'WAITING_PART': ['IN_REPAIR', 'QUALITY_CHECK', 'WAITING_PICKUP', 'CANCELLED'],
                'QUALITY_CHECK': ['WAITING_PICKUP', 'IN_REPAIR', 'CANCELLED'],
                'WAITING_PICKUP': ['DELIVERED', 'CANCELLED'],
                'DELIVERED': [],
                'CANCELLED': []
            };

            const allowedStatuses = validTransitions[existing.status] || [];
            if (existing.status === input.status) {
                throw new AppError('OS is already in this status', 400, 'SAME_STATUS');
            }
            if (input.status !== 'CANCELLED' && !allowedStatuses.includes(input.status)) {
                throw new AppError(
                    `Transição de status inválida: ${existing.status} -> ${input.status}. Status permitido: ${allowedStatuses.join(', ') || 'nenhum'}`,
                    400,
                    'INVALID_TRANSITION'
                );
            }

            const updateData: Prisma.ServiceOrderUpdateInput = {
                status: input.status,
            };

            if (input.status === 'CANCELLED') {
                await CommissionEngine.cancel(tx as any, storeId, { serviceOrderId: id });

                updateData.lostAt = existing.lostAt || new Date();
                updateData.rejectionReason = input.notes && isValidLossReason(input.notes) ? input.notes : 'OTHER';
                // ✅ CRITICAL: Reset paidAmount and paymentStatus so cancelled OS doesn't show as partially paid
                updateData.paidAmount = 0;
                updateData.paymentStatus = 'PENDING';

                const items = existing.serviceItems || [];
                for (const item of items) {
                    if (item.productId) {
                        const product = await tx.product.findFirst({
                            where: { id: item.productId, storeId }
                        });

                        if (product) {
                            await tx.stockMovement.create({
                                data: {
                                    storeId,
                                    productId: item.productId,
                                    type: 'ENTRY',
                                    quantity: item.quantity,
                                    costPrice: product.costPrice,
                                    referenceId: id,
                                    reason: `Estorno de Peça (Cancelamento OS #${existing.osNumber})`,
                                    operatorId: userId
                                }
                            });

                            await tx.product.update({
                                where: { id: item.productId, storeId },
                                data: { stock: { increment: item.quantity } }
                            });
                        }
                    }
                }

                await tx.financialTransaction.updateMany({
                    where: { serviceOrderId: id, storeId },
                    data: { status: 'CANCELLED' }
                });

                await tx.cashMovement.updateMany({
                    where: { referenceId: id, storeId },
                    data: { status: 'CANCELLED', reason: `[ESTORNADA] Cancelamento OS #${existing.osNumber}` }
                });

                await LifecycleEngine.voidByServiceOrder(storeId, id);
            }

            if (input.status === 'IN_REPAIR' && !existing.startedAt) {
                updateData.startedAt = new Date();
                updateData.approvedAt = existing.approvedAt || new Date();
            }

            updateData.lastContactAt = new Date();
            if (input.status === 'WAITING_PICKUP' || input.status === 'DELIVERED') {
                updateData.completedAt = new Date();
            }
            if (input.status === 'DELIVERED') {
                updateData.deliveredAt = new Date();
                await CreationEngine.fromServiceOrder(storeId, id);
            }

            // ✅ ATOMIC: Deduct stock INSIDE the same transaction as OS status update
            // This prevents the race condition where OS is committed but stock deduction fails

            // CRITICAL: Use idempotency key for the ENTIRE stock deduction operation
            // by checking if ANY stock movement exists for this OS+status combination
            if (input.status === 'WAITING_PICKUP') {
                // Check if any stock movement exists for this OS at all (idempotency for entire operation)
                const existingMovements = await tx.stockMovement.findFirst({
                    where: { referenceId: id, type: 'OS', storeId } // SECURITY: added storeId
                });

                if (existingMovements) {
                    // Already processed stock deduction for this OS - skip entirely
                    logger.info('Stock deduction already processed for this OS status transition', {
                        osId: id,
                        status: input.status
                    });
                } else {
                    const itemsWithProducts = existing.serviceItems
                        .filter((item: any) => item.productId && item.quantity > 0)
                        .map((item: any) => ({
                            productId: item.productId,
                            quantity: item.quantity,
                        }));

                    for (const item of itemsWithProducts) {
                        if (item.quantity <= 0) continue;

                        const product = await tx.product.findFirst({
                            where: { id: item.productId, storeId },
                        });

                        if (!product) {
                            throw new AppError(`Produto ${item.productId} não encontrado`, 400);
                        }

                        // Verify for negative stock
                        if (product.stock - item.quantity < 0 && !product.allowNegative) {
                            throw new AppError(
                                `Estoque insuficiente para ${product.name} (atual: ${product.stock}, necessário: ${item.quantity})`,
                                400
                            );
                        }

                        // Create movement record
                        await tx.stockMovement.create({
                            data: {
                                storeId,
                                productId: item.productId,
                                type: 'OS',
                                quantity: -item.quantity,
                                costPrice: product.costPrice,
                                referenceId: id,
                                reason: `Consumo em OS #${existing.osNumber}`,
                                operatorId: userId,
                            },
                        });

                        // Update product stock
                        await tx.product.update({
                            where: { id: item.productId, storeId }, // SECURITY: added storeId to prevent cross-tenant stock manipulation
                            data: {
                                stock: { decrement: item.quantity },
                            },
                        });
                    }
                }
            }

            return await tx.serviceOrder.update({
                where: { id, storeId },
                data: {
                    ...updateData,
                    statusHistory: {
                        create: {
                            storeId,
                            fromStatus: existing.status,
                            toStatus: input.status,
                            changedBy: userId,
                            notes: input.notes || null,
                        },
                    },
                },
                include: {
                    client: { select: { id: true, name: true } },
                    technician: { select: { id: true, name: true } },
                    statusHistory: { orderBy: { createdAt: 'asc' } },
                },
            });
        }, {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        });

        // Use captured data from inside transaction
        await AuditService.log({
            storeId,
            userId,
            module: 'SERVICE_ORDER',
            action: `UPDATE_STATUS_${input.status}`,
            recordId: id,
            recordType: 'ServiceOrder',
            previousData: { status: postTxData.status },
            newData: { status: input.status, notes: input.notes },
            financialImpactCents: input.status === 'CANCELLED' ? Number(postTxData.totalAmount) : 0,
            riskLevel: input.status === 'CANCELLED' ? 'HIGH' : 'LOW'
        });

        if (input.status === 'DELIVERED') {
            EventBus.emit(SystemEvents.SERVICE_ORDER_DELIVERED, {
                storeId,
                osId: id,
                userId
            });
        }

        await DashboardService.invalidateCache(storeId);

        logger.info('OS_STATUS_CHANGED', {
            storeId,
            osId: id,
            osNumber: postTxData.osNumber,
            fromStatus: postTxData.status,
            toStatus: input.status,
            changedBy: userId,
            timestamp: new Date().toISOString()
        });

        return order;
    },

    addPayment: async function(storeId: string, id: string, userId: string, input: CreatePaymentInput) {
        const currentRegister = await prisma.cashRegister.findFirst({
            where: { storeId, operatorId: userId, status: { in: ['OPEN', 'REOPENED'] } }
        });
        if (!currentRegister) {
            throw new AppError('Não há um caixa aberto para este operador. Abra o caixa primeiro para receber pagamentos.');
        }

        let feePercentage = 0;
        let fixedFee = 0;
        let machineSnapshot: { id: string; name: string; operator: string } | null = null;

        if (['CREDIT_CARD', 'DEBIT_CARD'].includes(input.method) && input.machineId) {
            try {
                const machine = await CardMachineService.getById(storeId, input.machineId);
                fixedFee = machine.fixedFee;
                machineSnapshot = { id: machine.id, name: machine.name, operator: machine.operator };

                if (input.method === 'DEBIT_CARD') {
                    feePercentage = Number(machine.debitFee);
                } else {
                    const installmentFees = machine.installmentFees as Record<string, number>;
                    feePercentage = installmentFees[input.installments.toString()] || Number(machine.credit1xFee);
                }

                if (machine.hasAutoAdvance) {
                    feePercentage += Number(machine.advanceFee);
                }
            } catch (err) {
                logger.error('Erro ao buscar máquina de cartão para taxa', { error: err });
                feePercentage = 0;
            }
        }

        const { feeAmount, netAmount } = FinancialEngine.calculateCardFee({
            amount: input.amount,
            feePercentage,
            fixedFee,
            passFee: false
        });

        const todayUTC = startOfDayUTC();

        const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const order = await tx.serviceOrder.findFirst({
                where: { id, storeId },
                select: {
                    id: true, osNumber: true, totalAmount: true, paidAmount: true,
                    status: true, technicianId: true, partsCost: true, createdAt: true
                }
            });
            if (!order) throw new NotFoundError('Service Order');

            // Idempotency check inside transaction
            if (input.idempotencyKey) {
                const existing = await tx.payment.findFirst({
                    where: { storeId, idempotencyKey: input.idempotencyKey },
                });
                if (existing) {
                    const paidAgg = await tx.payment.aggregate({
                        where: { serviceOrderId: id, storeId },
                        _sum: { amount: true }
                    });
                    const actualPaidAmount = paidAgg._sum.amount ?? 0;
                    const paymentStatus: 'PENDING' | 'PAID' | 'PARTIAL' =
                        actualPaidAmount >= order.totalAmount ? 'PAID' : 'PARTIAL';
                    logger.info('Idempotent payment returned (already exists)', {
                        storeId, osId: id, idempotencyKey: input.idempotencyKey, paymentId: existing.id
                    });
                    return { createdPayment: existing, order, actualPaidAmount, paymentStatus };
                }
            }

            if (order.status === 'CANCELLED') {
                throw new AppError(
                    'Não é possível registrar pagamento em uma OS cancelada.',
                    400, 'OS_CANCELLED'
                );
            }

            await PeriodService.validatePeriodOpen(storeId, order.createdAt);

            const defaultCashAccount = await tx.bankAccount.findFirst({
                where: { storeId, type: 'CASH', isActive: true },
                select: { id: true },
                orderBy: { createdAt: 'asc' },
            });
            const defaultCashAccountId = defaultCashAccount?.id ?? null;

            // Calculate what total would be AFTER this payment (before creating)
            const paidAgg = await tx.payment.aggregate({
                where: { serviceOrderId: id, storeId },
                _sum: { amount: true }
            });
            const actualPaidAmount = (paidAgg._sum.amount ?? 0) + input.amount;

            if (actualPaidAmount > order.totalAmount) {
                throw new AppError('Payment exceeds the total amount', 400, 'OVERPAYMENT');
            }

            let createdPayment;
            try {
                createdPayment = await tx.payment.create({
                    data: {
                        storeId,
                        serviceOrderId: id,
                        amount: input.amount,
                        method: input.method,
                        feePercentage: feePercentage || null,
                        feeAmount: feeAmount || null,
                        netAmount,
                        installments: input.installments,
                        reference: input.reference || null,
                        notes: input.notes || null,
                        receivedBy: userId,
                        idempotencyKey: input.idempotencyKey || null,
                        machineId: machineSnapshot?.id || null,
                        machineNameSnapshot: machineSnapshot?.name || null,
                        operatorSnapshot: machineSnapshot?.operator || null,
                    },
                });
            } catch (error: unknown) {
                // Handle race condition: another request created the payment with same idempotencyKey
                // This can happen when two concurrent requests try to create the same idempotent payment
                const prismaError = error as { code?: string };
                if (prismaError?.code === 'P2002') {
                    logger.info('Concurrent idempotent payment detected, returning existing', {
                        storeId, osId: id, idempotencyKey: input.idempotencyKey
                    });
                    const existingPayment = await tx.payment.findFirst({
                        where: { storeId, idempotencyKey: input.idempotencyKey }
                    });
                    if (existingPayment) {
                        // Recalculate actualPaidAmount for consistency
                        const paidAgg = await tx.payment.aggregate({
                            where: { serviceOrderId: id, storeId },
                            _sum: { amount: true }
                        });
                        const recoveredPaidAmount = paidAgg._sum.amount ?? 0;
                        const recoveredPaymentStatus: 'PENDING' | 'PAID' | 'PARTIAL' =
                            recoveredPaidAmount >= order.totalAmount ? 'PAID' : 'PARTIAL';
                        return { createdPayment: existingPayment, order, actualPaidAmount: recoveredPaidAmount, paymentStatus: recoveredPaymentStatus };
                    }
                }
                throw error;
            }

            const paymentStatus: 'PENDING' | 'PAID' | 'PARTIAL' =
                actualPaidAmount >= order.totalAmount ? 'PAID' : 'PARTIAL';

            await tx.serviceOrder.update({
                where: { id, storeId },
                data: { paidAmount: actualPaidAmount, paymentStatus },
            });

            await tx.cashMovement.create({
                data: {
                    storeId,
                    cashRegisterId: currentRegister.id,
                    type: 'IN',
                    status: 'ACTIVE',
                    amount: input.amount,
                    method: input.method,
                    reason: `Recebimento OS #${order.osNumber}`,
                    referenceId: order.id,
                    operatorId: userId
                }
            });

            await tx.financialTransaction.create({
                data: {
                    storeId,
                    type: 'IN',
                    status: 'PAID',
                    amount: netAmount,
                    originalAmount: input.amount,
                    dueDate: todayUTC,
                    paidDate: todayUTC,
                    description: `Recebimento OS #${order.osNumber}`,
                    paymentMethod: input.method,
                    serviceOrderId: order.id,
                    accountId: defaultCashAccountId,
                    notes: `Fee: ${feeAmount || 0}`,
                    machineId: machineSnapshot?.id || null,
                    machineNameSnapshot: machineSnapshot?.name || null,
                    operatorSnapshot: machineSnapshot?.operator || null,
                    grossAmount: input.amount,
                    feeAmount: feeAmount || 0,
                    feePercentage: feePercentage ? String(feePercentage) : null
                }
            });

            const { StoreDailyMetricService } = await import('../../services/store-daily-metric.service.js');
            await StoreDailyMetricService.recordTransaction(tx, storeId, 'IN', netAmount);

            if (order.technicianId) {
                // ✅ CORRIGIDO: Para partial payments, technician earnsonly on their labor portion.
                // Não deduzimos partsCost de pagamentos parciais (é proporcional e conflituoso).
                // Para full payments (last payment), deduzimos partsCost para calcular profit real.
                const willFullyPay = (paidAgg._sum.amount ?? 0) + input.amount >= order.totalAmount;
                const profitAmount = willFullyPay
                    ? Math.max(0, Math.floor(netAmount - order.partsCost))
                    : netAmount; // Partial: commission on full net (technician earns on their work)
                await CommissionEngine.generate(tx as any, {
                    storeId,
                    userId: order.technicianId,
                    module: 'os',
                    serviceOrderId: order.id,
                    grossAmount: input.amount,
                    netAmount: netAmount,
                    profitAmount
                });
            }

            await AuditService.log({
                storeId,
                userId,
                module: 'SERVICE_ORDER',
                action: 'OS_PAYMENT_ADDED',
                recordId: id,
                recordType: 'ServiceOrder',
                newData: {
                    userId,
                    serviceOrderId: id,
                    paymentMethod: input.method,
                    amount: input.amount,
                    previousPaidAmount: order.paidAmount,
                    newPaidAmount: actualPaidAmount,
                    idempotencyKey: input.idempotencyKey,
                },
                financialImpactCents: input.amount,
                riskLevel: 'LOW'
            });

            return { createdPayment, order, actualPaidAmount, paymentStatus };
        }, {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable
        });

        logger.info('Payment added to service order', {
            storeId,
            osId: id,
            paymentId: result.createdPayment.id,
            amount: input.amount,
            method: input.method,
            netAmount,
        });

        await DashboardService.invalidateCache(storeId);

        return {
            payment: result.createdPayment,
            orderBalance: {
                totalAmount: result.order.totalAmount,
                paidAmount: result.actualPaidAmount,
                remaining: result.order.totalAmount - result.actualPaidAmount,
                paymentStatus: result.paymentStatus,
            },
        };
    },
};

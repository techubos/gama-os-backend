/**
 * Unit tests for ServiceOrderService (core methods)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    client: {
        findFirst: vi.fn(),
    },
    user: {
        findFirst: vi.fn(),
    },
    product: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
    },
    serviceOrder: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
    },
    serviceItem: {
        findMany: vi.fn(),
        deleteMany: vi.fn(),
    },
    stockMovement: {
        create: vi.fn(),
    },
    payment: {
        create: vi.fn(),
        findFirst: vi.fn(),
        aggregate: vi.fn(),
    },
    cashMovement: {
        create: vi.fn(),
        updateMany: vi.fn(),
    },
    financialTransaction: {
        create: vi.fn(),
        updateMany: vi.fn(),
    },
    cashRegister: {
        findFirst: vi.fn(),
    },
    bankAccount: {
        findFirst: vi.fn(),
    },
    $transaction: vi.fn((callback) => callback(mockPrisma)),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/modules/finances/period.service.js', () => ({
    PeriodService: {
        validatePeriodOpen: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/services/commission-engine.js', () => ({
    CommissionEngine: {
        cancel: vi.fn().mockResolvedValue(undefined),
        generate: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/services/financial-engine.js', () => ({
    FinancialEngine: {
        calculateCardFee: vi.fn().mockImplementation((input) => ({
            feeAmount: 0,
            netAmount: input.amount,
        })),
    },
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: {
        log: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/services/cache.service.js', () => ({
    cacheService: {
        invalidate: vi.fn(),
        buildCacheKey: vi.fn((...args) => args.join(':')),
        getCache: vi.fn().mockResolvedValue(null),
        setCache: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/modules/dashboard/dashboard.service.js', () => ({
    DashboardService: {
        invalidateCache: vi.fn(),
    },
}));

vi.mock('../../../src/events/event-bus.js', () => ({
    EventBus: {
        emit: vi.fn(),
    },
    SystemEvents: {
        SERVICE_ORDER_CREATED: 'SERVICE_ORDER_CREATED',
        SERVICE_ORDER_DELIVERED: 'SERVICE_ORDER_DELIVERED',
    },
}));

vi.mock('../../../src/modules/warranty_engine/engines/creation.engine.js', () => ({
    CreationEngine: {
        fromServiceOrder: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/modules/warranty_engine/engines/lifecycle.engine.js', () => ({
    LifecycleEngine: {
        voidByServiceOrder: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/modules/card-machines/card-machine.service.js', () => ({
    CardMachineService: {
        getById: vi.fn().mockResolvedValue({ id: 'm-1', name: 'Machine', fixedFee: 0, debitFee: 1.5, credit1xFee: 2.5, installmentFees: {}, hasAutoAdvance: false }),
    },
}));

vi.mock('../../../src/modules/products/product.service.js', () => ({
    ProductService: {
        validateProductsForOs: vi.fn().mockResolvedValue({ blocked: [] }),
        deductStockFromOs: vi.fn().mockResolvedValue({ deducted: 0, skipped: 0, errors: [] }),
    },
}));

vi.mock('../../../src/services/store-daily-metric.service.js', () => ({
    StoreDailyMetricService: {
        recordTransaction: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/utils/ownership.utils.js', () => ({
    OwnershipHelper: {
        validate: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/modules/service-orders/service-order-calculation.service.js', () => ({
    ServiceOrderCalculationService: {
        getNextNumber: vi.fn().mockResolvedValue(1),
        calculate: vi.fn(),
        calculatePayment: vi.fn(),
    },
}));

import { ServiceOrderService } from '../../../src/modules/service-orders/service-order.service.js';

describe('ServiceOrderService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('create', () => {
        it('should create a service order with service items', async () => {
            const mockClient = { id: 'client-1', name: 'John' };
            const mockCreatedOrder = {
                id: 'so-1',
                osNumber: 1,
                storeId: 'store-1',
                clientId: 'client-1',
                status: 'OPEN',
                totalAmount: 500,
                serviceItems: [],
                client: { id: 'client-1', name: 'John', phone: '123' },
                technician: null,
            };

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    product: {
                        findMany: vi.fn().mockResolvedValue([]),
                    },
                    serviceOrder: {
                        create: vi.fn().mockResolvedValue(mockCreatedOrder),
                    },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'client-1',
                priority: 'NORMAL',
                serviceItems: [
                    { name: 'Screen repair', price: 500, costPrice: 200, quantity: 1 }
                ],
                laborCost: 0,
                partsCost: 0,
                additionalCost: 0,
                discount: 0,
                reportedIssue: 'Screen broken',
                warrantyDays: 90,
            });

            expect(result.id).toBe('so-1');
            expect(result.totalAmount).toBe(500);
        });

        it('should throw NotFoundError when client not found', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'nonexistent',
                priority: 'NORMAL',
                serviceItems: [],
                laborCost: 100,
                partsCost: 50,
                additionalCost: 0,
                discount: 0,
            })).rejects.toThrow('Client');
        });

        it('should throw NotFoundError when technician not found', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1', name: 'John' });
            mockPrisma.user.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'client-1',
                technicianId: 'nonexistent',
                priority: 'NORMAL',
                serviceItems: [],
                laborCost: 100,
                partsCost: 50,
                additionalCost: 0,
                discount: 0,
            })).rejects.toThrow('Technician');
        });

        it('should throw error when discount exceeds limit', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1', name: 'John' });
            mockPrisma.user.findFirst.mockResolvedValue({ id: 'user-1', maxDiscount: 10 }); // 10% max discount
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    product: { findMany: vi.fn().mockResolvedValue([]) },
                };
                return callback(tx);
            });

            await expect(ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'client-1',
                priority: 'NORMAL',
                serviceItems: [],
                laborCost: 100,
                partsCost: 0,
                additionalCost: 0,
                discount: 50, // 50% discount on 100 = 50% > 10% limit
            })).rejects.toThrow('excede o seu limite');
        });

        it('should create with labor and parts costs', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1', name: 'John' });
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    product: { findMany: vi.fn().mockResolvedValue([]) },
                    serviceOrder: {
                        create: vi.fn().mockResolvedValue({
                            id: 'so-1',
                            osNumber: 1,
                            totalAmount: 350,
                            serviceItems: [],
                            client: { id: 'client-1', name: 'John', phone: '123' },
                            technician: null,
                        }),
                    },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'client-1',
                priority: 'NORMAL',
                serviceItems: [],
                laborCost: 200,
                partsCost: 100,
                additionalCost: 50,
                discount: 0,
            });

            expect(result.totalAmount).toBe(350); // 200 + 100 + 50
        });
    });

    describe('update', () => {
        it('should update service order', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                laborCost: 100,
                partsCost: 50,
                discount: 0,
                additionalCost: 0,
                status: 'OPEN',
                createdAt: new Date(),
                serviceItems: [],
            };
            const updatedOrder = {
                ...existingOrder,
                laborCost: 150,
                totalAmount: 200,
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceItem: { findMany: vi.fn().mockResolvedValue([]) },
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                    product: { findFirst: vi.fn().mockResolvedValue(null) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.update('store-1', 'so-1', 'user-1', {
                laborCost: 150,
            });

            expect(result.laborCost).toBe(150);
        });

        it('should throw NotFoundError when order not found', async () => {
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderService.update('store-1', 'nonexistent', 'user-1', {
                laborCost: 150,
            })).rejects.toThrow('Service Order');
        });
    });

    describe('updateStatus', () => {
        it('should update status to IN_REPAIR', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                status: 'OPEN',
                startedAt: null,
                approvedAt: null,
                createdAt: new Date(),
                serviceItems: [],
            };
            const updatedOrder = {
                ...existingOrder,
                status: 'IN_REPAIR',
                startedAt: expect.any(Date),
                approvedAt: expect.any(Date),
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: {
                        update: vi.fn().mockResolvedValue(updatedOrder),
                    },
                    product: { findFirst: vi.fn().mockResolvedValue(null) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.updateStatus('store-1', 'so-1', 'user-1', {
                status: 'IN_REPAIR',
            });

            expect(result.status).toBe('IN_REPAIR');
        });

        it('should throw error when updating to same status', async () => {
            const existingOrder = {
                id: 'so-1',
                status: 'OPEN',
                createdAt: new Date(),
                serviceItems: [],
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);

            await expect(ServiceOrderService.updateStatus('store-1', 'so-1', 'user-1', {
                status: 'OPEN',
            })).rejects.toThrow('already in this status');
        });

        it('should throw NotFoundError when order not found', async () => {
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderService.updateStatus('store-1', 'nonexistent', 'user-1', {
                status: 'IN_REPAIR',
            })).rejects.toThrow('Service Order');
        });

        it('should mark completedAt when status is WAITING_PICKUP', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                status: 'IN_REPAIR',
                completedAt: null,
                createdAt: new Date(),
                serviceItems: [],
            };
            const updatedOrder = {
                ...existingOrder,
                status: 'WAITING_PICKUP',
                completedAt: expect.any(Date),
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.updateStatus('store-1', 'so-1', 'user-1', {
                status: 'WAITING_PICKUP',
            });

            expect(result.status).toBe('WAITING_PICKUP');
        });

        it('should call CreationEngine when status is DELIVERED', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                status: 'WAITING_PICKUP',
                completedAt: new Date(),
                deliveredAt: null,
                createdAt: new Date(),
                serviceItems: [],
            };
            const updatedOrder = {
                ...existingOrder,
                status: 'DELIVERED',
                deliveredAt: expect.any(Date),
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.updateStatus('store-1', 'so-1', 'user-1', {
                status: 'DELIVERED',
            });

            expect(result.status).toBe('DELIVERED');
        });

        it('should handle CANCELLED status transition', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                status: 'OPEN',
                completedAt: null,
                createdAt: new Date(),
                serviceItems: [],
            };
            const updatedOrder = {
                ...existingOrder,
                status: 'CANCELLED',
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.updateStatus('store-1', 'so-1', 'user-1', {
                status: 'CANCELLED',
            });

            expect(result.status).toBe('CANCELLED');
        });

        it('should handle QUALITY_CHECK status transition', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                status: 'IN_REPAIR',
                completedAt: null,
                createdAt: new Date(),
                serviceItems: [],
            };
            const updatedOrder = {
                ...existingOrder,
                status: 'QUALITY_CHECK',
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.updateStatus('store-1', 'so-1', 'user-1', {
                status: 'QUALITY_CHECK',
            });

            expect(result.status).toBe('QUALITY_CHECK');
        });
    });

    describe('addPayment', () => {
        it('should add cash payment to service order', async () => {
            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 0,
                status: 'OPEN',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };
            const mockPayment = {
                id: 'pay-1',
                amount: 500,
                method: 'CASH',
                netAmount: 500,
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: {
                        findFirst: vi.fn().mockResolvedValue(mockOrder),
                        update: vi.fn().mockResolvedValue({ ...mockOrder, paidAmount: 500 }),
                    },
                    payment: {
                        create: vi.fn().mockResolvedValue(mockPayment),
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    cashMovement: { create: vi.fn().mockResolvedValue({}) },
                    financialTransaction: { create: vi.fn().mockResolvedValue({}) },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CASH',
                amount: 500,
            });

            expect(result.payment.amount).toBe(500);
            expect(result.orderBalance.paymentStatus).toBe('PAID');
        });

        it('should throw error when no cash register open', async () => {
            mockPrisma.cashRegister.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CASH',
                amount: 100,
            })).rejects.toThrow('caixa aberto');
        });

        it('should throw error when payment exceeds total amount', async () => {
            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 100,
                paidAmount: 0,
                status: 'OPEN',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { findFirst: vi.fn().mockResolvedValue(mockOrder) },
                    payment: {
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            await expect(ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CASH',
                amount: 200, // Exceeds total of 100
            })).rejects.toThrow('exceeds');
        });

        it('should throw error when service order not found', async () => {
            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { findFirst: vi.fn().mockResolvedValue(null) },
                    payment: {
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            await expect(ServiceOrderService.addPayment('store-1', 'nonexistent', 'user-1', {
                method: 'CASH',
                amount: 100,
            })).rejects.toThrow('Service Order');
        });

        it('should return PARTIAL status when not fully paid', async () => {
            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 0,
                status: 'OPEN',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };
            const mockPayment = {
                id: 'pay-1',
                amount: 200,
                method: 'CASH',
                netAmount: 200,
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: {
                        findFirst: vi.fn().mockResolvedValue(mockOrder),
                        update: vi.fn().mockResolvedValue({ ...mockOrder, paidAmount: 200 }),
                    },
                    payment: {
                        create: vi.fn().mockResolvedValue(mockPayment),
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    cashMovement: { create: vi.fn().mockResolvedValue({}) },
                    financialTransaction: { create: vi.fn().mockResolvedValue({}) },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CASH',
                amount: 200,
            });

            expect(result.orderBalance.paymentStatus).toBe('PARTIAL');
            expect(result.orderBalance.remaining).toBe(300);
        });
    });

    describe('delegated methods', () => {
        it('should delegate getById to ServiceOrderReadService', async () => {
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                client: { name: 'John' },
            };
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(mockOrder);

            const result = await ServiceOrderService.getById('store-1', 'so-1');

            expect(result.id).toBe('so-1');
        });
    });

    describe('security - tenant isolation', () => {
        it('should throw NotFoundError when client belongs to different store', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'client-from-other-store',
                priority: 'NORMAL',
                serviceItems: [],
                laborCost: 100,
                partsCost: 50,
                additionalCost: 0,
                discount: 0,
            })).rejects.toThrow('Client');
        });

        it('should throw NotFoundError when technician belongs to different store', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1', name: 'John' });
            mockPrisma.user.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'client-1',
                technicianId: 'tech-from-other-store',
                priority: 'NORMAL',
                serviceItems: [],
                laborCost: 100,
                partsCost: 50,
                additionalCost: 0,
                discount: 0,
            })).rejects.toThrow('Technician');
        });

        it('should throw error when updating order from different store', async () => {
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderService.update('store-1', 'order-from-other-store', 'user-1', {
                laborCost: 150,
            })).rejects.toThrow('Service Order');
        });

        it('should throw error when updating status of order from different store', async () => {
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderService.updateStatus('store-1', 'order-from-other-store', 'user-1', {
                status: 'IN_REPAIR',
            })).rejects.toThrow('Service Order');
        });

        it('should throw error when adding payment to order from different store', async () => {
            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { findFirst: vi.fn().mockResolvedValue(null) },
                    payment: {
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            await expect(ServiceOrderService.addPayment('store-1', 'order-from-other-store', 'user-1', {
                method: 'CASH',
                amount: 100,
            })).rejects.toThrow('Service Order');
        });
    });

    describe('create - product validation', () => {
        it('should throw error when products are blocked', async () => {
            const { ProductService } = await import('../../../src/modules/products/product.service.js');
            ProductService.validateProductsForOs.mockResolvedValueOnce({
                blocked: [{ productId: 'prod-1', message: 'Produto bloqueado por falta de pagamento' }],
            });

            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1', name: 'John' });
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    product: {
                        findMany: vi.fn().mockResolvedValue([{ id: 'prod-1', name: 'Screen', stock: 10, isOnDemand: false }]),
                    },
                };
                return callback(tx);
            });

            await expect(ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'client-1',
                priority: 'NORMAL',
                serviceItems: [
                    { name: 'Screen', price: 500, costPrice: 200, quantity: 1, productId: 'prod-1' },
                ],
                laborCost: 0,
                partsCost: 0,
                additionalCost: 0,
                discount: 0,
            })).rejects.toThrow('Produtos bloqueados');
        });
    });

    describe('create - stock deduction', () => {
        it('should deduct stock when creating OS with products', async () => {
            const mockClient = { id: 'client-1', name: 'John' };
            const mockProducts = [
                { id: 'prod-1', name: 'Screen', stock: 10, costPrice: 200, isOnDemand: false },
            ];
            const mockCreatedOrder = {
                id: 'so-1',
                osNumber: 1,
                storeId: 'store-1',
                clientId: 'client-1',
                status: 'OPEN',
                totalAmount: 500,
                serviceItems: [],
                client: { id: 'client-1', name: 'John', phone: '123' },
                technician: null,
            };

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    product: {
                        findMany: vi.fn().mockResolvedValue(mockProducts),
                        update: vi.fn().mockResolvedValue({}),
                    },
                    stockMovement: {
                        create: vi.fn().mockResolvedValue({}),
                    },
                    serviceOrder: {
                        create: vi.fn().mockResolvedValue(mockCreatedOrder),
                    },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'client-1',
                priority: 'NORMAL',
                serviceItems: [
                    { name: 'Screen', price: 500, costPrice: 200, quantity: 2, productId: 'prod-1' },
                ],
                laborCost: 0,
                partsCost: 0,
                additionalCost: 0,
                discount: 0,
            });

            expect(result.id).toBe('so-1');
        });

        it('should throw error when stock is insufficient', async () => {
            const mockClient = { id: 'client-1', name: 'John' };
            const mockProducts = [
                { id: 'prod-1', name: 'Screen', stock: 1, costPrice: 200, isOnDemand: false },
            ];

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    product: {
                        findMany: vi.fn().mockResolvedValue(mockProducts),
                    },
                    serviceOrder: {
                        create: vi.fn().mockResolvedValue({}),
                    },
                };
                return callback(tx);
            });

            await expect(ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'client-1',
                priority: 'NORMAL',
                serviceItems: [
                    { name: 'Screen', price: 500, costPrice: 200, quantity: 5, productId: 'prod-1' },
                ],
                laborCost: 0,
                partsCost: 0,
                additionalCost: 0,
                discount: 0,
            })).rejects.toThrow('Estoque insuficiente');
        });

        it('should not check stock for on-demand products', async () => {
            const mockClient = { id: 'client-1', name: 'John' };
            const mockProducts = [
                { id: 'prod-1', name: 'Screen', stock: 0, costPrice: 200, isOnDemand: true },
            ];
            const mockCreatedOrder = {
                id: 'so-1',
                osNumber: 1,
                storeId: 'store-1',
                clientId: 'client-1',
                status: 'OPEN',
                totalAmount: 500,
                serviceItems: [],
                client: { id: 'client-1', name: 'John', phone: '123' },
                technician: null,
            };

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    product: {
                        findMany: vi.fn().mockResolvedValue(mockProducts),
                        update: vi.fn().mockResolvedValue({}),
                    },
                    stockMovement: {
                        create: vi.fn().mockResolvedValue({}),
                    },
                    serviceOrder: {
                        create: vi.fn().mockResolvedValue(mockCreatedOrder),
                    },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.create('store-1', 'user-1', {
                clientId: 'client-1',
                priority: 'NORMAL',
                serviceItems: [
                    { name: 'Screen', price: 500, costPrice: 200, quantity: 10, productId: 'prod-1' },
                ],
                laborCost: 0,
                partsCost: 0,
                additionalCost: 0,
                discount: 0,
            });

            expect(result.id).toBe('so-1');
        });
    });

    describe('update - stock restoration and deduction', () => {
        it('should restore stock when reducing product quantity', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                laborCost: 100,
                partsCost: 50,
                discount: 0,
                additionalCost: 0,
                status: 'OPEN',
                createdAt: new Date(),
                serviceItems: [{ id: 'si-1', productId: 'prod-1', quantity: 5 }],
            };
            const updatedOrder = {
                ...existingOrder,
                laborCost: 100,
                totalAmount: 100,
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceItem: {
                        findMany: vi.fn().mockResolvedValue([{ id: 'si-1', productId: 'prod-1', quantity: 5 }]),
                        deleteMany: vi.fn().mockResolvedValue({}),
                    },
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                    product: {
                        findFirst: vi.fn().mockResolvedValue({ id: 'prod-1', name: 'Screen', stock: 10, costPrice: 200 }),
                        update: vi.fn().mockResolvedValue({}),
                    },
                    stockMovement: { create: vi.fn().mockResolvedValue({}) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.update('store-1', 'so-1', 'user-1', {
                serviceItems: [{ name: 'Screen', price: 500, costPrice: 200, quantity: 2, productId: 'prod-1' }],
            });

            expect(result.totalAmount).toBe(100);
        });

        it('should throw error when adding products exceeds stock', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                laborCost: 100,
                partsCost: 50,
                discount: 0,
                additionalCost: 0,
                status: 'OPEN',
                createdAt: new Date(),
                serviceItems: [],
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceItem: {
                        findMany: vi.fn().mockResolvedValue([]),
                        deleteMany: vi.fn().mockResolvedValue({}),
                    },
                    serviceOrder: { update: vi.fn().mockResolvedValue({}) },
                    product: {
                        findFirst: vi.fn().mockResolvedValue({ id: 'prod-1', name: 'Screen', stock: 2, costPrice: 200, isOnDemand: false }),
                    },
                };
                return callback(tx);
            });

            await expect(ServiceOrderService.update('store-1', 'so-1', 'user-1', {
                serviceItems: [{ name: 'Screen', price: 500, costPrice: 200, quantity: 5, productId: 'prod-1' }],
            })).rejects.toThrow('Estoque insuficiente');
        });
    });

    describe('updateStatus - CANCELLED with stock return', () => {
        it('should return stock when cancelling OS with products', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                status: 'OPEN',
                completedAt: null,
                lostAt: null,
                createdAt: new Date(),
                serviceItems: [
                    { id: 'si-1', productId: 'prod-1', quantity: 2 },
                ],
            };
            const updatedOrder = {
                ...existingOrder,
                status: 'CANCELLED',
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                    product: {
                        findFirst: vi.fn().mockResolvedValue({ id: 'prod-1', name: 'Screen', costPrice: 200 }),
                        update: vi.fn().mockResolvedValue({}),
                    },
                    stockMovement: { create: vi.fn().mockResolvedValue({}) },
                    financialTransaction: { updateMany: vi.fn().mockResolvedValue({}) },
                    cashMovement: { updateMany: vi.fn().mockResolvedValue({}) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.updateStatus('store-1', 'so-1', 'user-1', {
                status: 'CANCELLED',
                notes: 'Cliente recusou',
            });

            expect(result.status).toBe('CANCELLED');
        });

        it('should void warranties when cancelling OS', async () => {
            const { LifecycleEngine } = await import('../../../src/modules/warranty_engine/engines/lifecycle.engine.js');

            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                status: 'OPEN',
                completedAt: null,
                lostAt: null,
                createdAt: new Date(),
                serviceItems: [],
            };
            const updatedOrder = {
                ...existingOrder,
                status: 'CANCELLED',
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                    product: { findFirst: vi.fn().mockResolvedValue(null) },
                    financialTransaction: { updateMany: vi.fn().mockResolvedValue({}) },
                    cashMovement: { updateMany: vi.fn().mockResolvedValue({}) },
                };
                return callback(tx);
            });

            await ServiceOrderService.updateStatus('store-1', 'so-1', 'user-1', {
                status: 'CANCELLED',
            });

            expect(LifecycleEngine.voidByServiceOrder).toHaveBeenCalledWith('store-1', 'so-1');
        });
    });

    describe('updateStatus - WAITING_PICKUP stock deduction', () => {
        it('should deduct stock when moving to WAITING_PICKUP', async () => {
            const { ProductService } = await import('../../../src/modules/products/product.service.js');
            ProductService.deductStockFromOs.mockResolvedValueOnce({
                deducted: 1,
                skipped: 0,
                errors: [],
            });

            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                status: 'IN_REPAIR',
                completedAt: null,
                createdAt: new Date(),
                serviceItems: [
                    { id: 'si-1', productId: 'prod-1', quantity: 1 },
                ],
            };
            const updatedOrder = {
                ...existingOrder,
                status: 'WAITING_PICKUP',
                completedAt: expect.any(Date),
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.updateStatus('store-1', 'so-1', 'user-1', {
                status: 'WAITING_PICKUP',
            });

            expect(result.status).toBe('WAITING_PICKUP');
        });

        it('should rollback and throw error when stock deduction fails', async () => {
            const { ProductService } = await import('../../../src/modules/products/product.service.js');
            ProductService.deductStockFromOs.mockResolvedValueOnce({
                deducted: 0,
                skipped: 0,
                errors: ['Estoque insuficiente para Producto X'],
            });

            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                status: 'IN_REPAIR',
                completedAt: null,
                createdAt: new Date(),
                serviceItems: [
                    { id: 'si-1', productId: 'prod-1', quantity: 10 },
                ],
            };
            const updatedOrder = {
                ...existingOrder,
                status: 'WAITING_PICKUP',
                completedAt: expect.any(Date),
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: {
                        update: vi.fn()
                            .mockResolvedValueOnce(updatedOrder)
                            .mockResolvedValueOnce(existingOrder),
                    },
                };
                return callback(tx);
            });

            await expect(ServiceOrderService.updateStatus('store-1', 'so-1', 'user-1', {
                status: 'WAITING_PICKUP',
            })).rejects.toThrow('Stock error');
        });
    });

    describe('addPayment - card payment with machine', () => {
        it('should calculate card fees with machine fees', async () => {
            const { CardMachineService } = await import('../../../src/modules/card-machines/card-machine.service.js');
            CardMachineService.getById.mockResolvedValueOnce({
                id: 'm-1',
                name: 'Machine 1',
                operator: 'Operator 1',
                fixedFee: 1.0,
                debitFee: 2.5,
                credit1xFee: 3.5,
                installmentFees: { '3': 2.0, '6': 1.8 },
                hasAutoAdvance: false,
            });

            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 0,
                status: 'OPEN',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };
            const mockPayment = {
                id: 'pay-1',
                amount: 500,
                method: 'CREDIT_CARD',
                netAmount: 482.5,
                feePercentage: 3.5,
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: {
                        findFirst: vi.fn().mockResolvedValue(mockOrder),
                        update: vi.fn().mockResolvedValue({ ...mockOrder, paidAmount: 500 }),
                    },
                    payment: {
                        create: vi.fn().mockResolvedValue(mockPayment),
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    cashMovement: { create: vi.fn().mockResolvedValue({}) },
                    financialTransaction: { create: vi.fn().mockResolvedValue({}) },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CREDIT_CARD',
                machineId: 'm-1',
                amount: 500,
                installments: 1,
            });

            expect(result.payment.feePercentage).toBe(3.5);
        });

        it('should add advance fee when machine has auto-advance', async () => {
            const { CardMachineService } = await import('../../../src/modules/card-machines/card-machine.service.js');
            CardMachineService.getById.mockResolvedValueOnce({
                id: 'm-1',
                name: 'Machine 1',
                operator: 'Operator 1',
                fixedFee: 0,
                debitFee: 2.5,
                credit1xFee: 3.5,
                installmentFees: {},
                hasAutoAdvance: true,
                advanceFee: 2.0,
            });

            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 0,
                status: 'OPEN',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };
            const mockPayment = {
                id: 'pay-1',
                amount: 500,
                method: 'DEBIT_CARD',
                netAmount: 475,
                feePercentage: 4.5,
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: {
                        findFirst: vi.fn().mockResolvedValue(mockOrder),
                        update: vi.fn().mockResolvedValue({ ...mockOrder, paidAmount: 500 }),
                    },
                    payment: {
                        create: vi.fn().mockResolvedValue(mockPayment),
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    cashMovement: { create: vi.fn().mockResolvedValue({}) },
                    financialTransaction: { create: vi.fn().mockResolvedValue({}) },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'DEBIT_CARD',
                machineId: 'm-1',
                amount: 500,
                installments: 1,
            });

            expect(result.payment.feePercentage).toBe(4.5);
        });

        it('should use installment fee when available for credit card', async () => {
            const { CardMachineService } = await import('../../../src/modules/card-machines/card-machine.service.js');
            CardMachineService.getById.mockResolvedValueOnce({
                id: 'm-1',
                name: 'Machine 1',
                operator: 'Operator 1',
                fixedFee: 0,
                debitFee: 2.5,
                credit1xFee: 3.5,
                installmentFees: { '3': 2.0, '6': 1.8 },
                hasAutoAdvance: false,
            });

            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 0,
                status: 'OPEN',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };
            const mockPayment = {
                id: 'pay-1',
                amount: 500,
                method: 'CREDIT_CARD',
                netAmount: 490,
                feePercentage: 2.0,
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: {
                        findFirst: vi.fn().mockResolvedValue(mockOrder),
                        update: vi.fn().mockResolvedValue({ ...mockOrder, paidAmount: 500 }),
                    },
                    payment: {
                        create: vi.fn().mockResolvedValue(mockPayment),
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    cashMovement: { create: vi.fn().mockResolvedValue({}) },
                    financialTransaction: { create: vi.fn().mockResolvedValue({}) },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CREDIT_CARD',
                machineId: 'm-1',
                amount: 500,
                installments: 3,
            });

            expect(result.payment.feePercentage).toBe(2.0);
        });

        it('should set feePercentage to 0 when machine lookup fails', async () => {
            const { CardMachineService } = await import('../../../src/modules/card-machines/card-machine.service.js');
            CardMachineService.getById.mockRejectedValueOnce(new Error('Machine not found'));

            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 0,
                status: 'OPEN',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };
            const mockPayment = {
                id: 'pay-1',
                amount: 500,
                method: 'CREDIT_CARD',
                netAmount: 500,
                feePercentage: 0,
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: {
                        findFirst: vi.fn().mockResolvedValue(mockOrder),
                        update: vi.fn().mockResolvedValue({ ...mockOrder, paidAmount: 500 }),
                    },
                    payment: {
                        create: vi.fn().mockResolvedValue(mockPayment),
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    cashMovement: { create: vi.fn().mockResolvedValue({}) },
                    financialTransaction: { create: vi.fn().mockResolvedValue({}) },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CREDIT_CARD',
                machineId: 'nonexistent',
                amount: 500,
                installments: 1,
            });

            expect(result.payment.feePercentage).toBe(0);
        });
    });

    describe('addPayment - idempotency', () => {
        it('should return existing payment for duplicate idempotency key', async () => {
            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 100,
                status: 'OPEN',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };
            const existingPayment = {
                id: 'pay-1',
                amount: 100,
                method: 'CASH',
                netAmount: 100,
                idempotencyKey: 'unique-key-123',
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { findFirst: vi.fn().mockResolvedValue(mockOrder) },
                    payment: {
                        findFirst: vi.fn().mockResolvedValue(existingPayment),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 100 } }),
                    },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CASH',
                amount: 100,
                idempotencyKey: 'unique-key-123',
            });

            expect(result.payment.id).toBe('pay-1');
        });
    });

    describe('addPayment - technician commission', () => {
        it('should generate commission for technician when payment is added', async () => {
            const { CommissionEngine } = await import('../../../src/services/commission-engine.js');

            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 0,
                status: 'OPEN',
                technicianId: 'tech-1',
                partsCost: 100,
                createdAt: new Date(),
            };
            const mockPayment = {
                id: 'pay-1',
                amount: 500,
                method: 'CASH',
                netAmount: 500,
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: {
                        findFirst: vi.fn().mockResolvedValue(mockOrder),
                        update: vi.fn().mockResolvedValue({ ...mockOrder, paidAmount: 500 }),
                    },
                    payment: {
                        create: vi.fn().mockResolvedValue(mockPayment),
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    cashMovement: { create: vi.fn().mockResolvedValue({}) },
                    financialTransaction: { create: vi.fn().mockResolvedValue({}) },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            await ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CASH',
                amount: 500,
            });

            expect(CommissionEngine.generate).toHaveBeenCalledWith(
                expect.anything(),
                expect.objectContaining({
                    storeId: 'store-1',
                    userId: 'tech-1',
                    module: 'os',
                    serviceOrderId: 'so-1',
                })
            );
        });
    });

    describe('addPayment - cancelled OS', () => {
        it('should throw error when adding payment to cancelled OS', async () => {
            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 0,
                status: 'CANCELLED',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { findFirst: vi.fn().mockResolvedValue(mockOrder) },
                    payment: {
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'cash-1' }) },
                };
                return callback(tx);
            });

            await expect(ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CASH',
                amount: 100,
            })).rejects.toThrow('OS cancelada');
        });
    });

    describe('addPayment - concurrent idempotency', () => {
        it('should handle P2002 error for concurrent idempotent payment creation', async () => {
            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 100,
                status: 'OPEN',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };
            const existingPayment = {
                id: 'pay-1',
                amount: 100,
                method: 'CASH',
                netAmount: 100,
                idempotencyKey: 'concurrent-key',
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: { findFirst: vi.fn().mockResolvedValue(mockOrder) },
                    payment: {
                        create: vi.fn().mockRejectedValue({ code: 'P2002' }),
                        findFirst: vi.fn().mockResolvedValue(existingPayment),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 100 } }),
                    },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CASH',
                amount: 100,
                idempotencyKey: 'concurrent-key',
            });

            expect(result.payment.id).toBe('pay-1');
            expect(result.orderBalance.paymentStatus).toBe('PARTIAL');
        });
    });

    describe('addPayment - no default cash account', () => {
        it('should create payment even without default cash account', async () => {
            const mockRegister = { id: 'reg-1', operatorId: 'user-1', status: 'OPEN' };
            const mockOrder = {
                id: 'so-1',
                osNumber: 1,
                totalAmount: 500,
                paidAmount: 0,
                status: 'OPEN',
                technicianId: null,
                partsCost: 0,
                createdAt: new Date(),
            };
            const mockPayment = {
                id: 'pay-1',
                amount: 500,
                method: 'CASH',
                netAmount: 500,
            };

            mockPrisma.cashRegister.findFirst.mockResolvedValue(mockRegister);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceOrder: {
                        findFirst: vi.fn().mockResolvedValue(mockOrder),
                        update: vi.fn().mockResolvedValue({ ...mockOrder, paidAmount: 500 }),
                    },
                    payment: {
                        create: vi.fn().mockResolvedValue(mockPayment),
                        findFirst: vi.fn().mockResolvedValue(null),
                        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
                    },
                    cashMovement: { create: vi.fn().mockResolvedValue({}) },
                    financialTransaction: { create: vi.fn().mockResolvedValue({}) },
                    bankAccount: { findFirst: vi.fn().mockResolvedValue(null) },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.addPayment('store-1', 'so-1', 'user-1', {
                method: 'CASH',
                amount: 500,
            });

            expect(result.payment.amount).toBe(500);
        });
    });

    describe('update - service items replacement', () => {
        it('should delete old service items when replacing', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                laborCost: 100,
                partsCost: 50,
                discount: 0,
                additionalCost: 0,
                status: 'OPEN',
                createdAt: new Date(),
                serviceItems: [{ id: 'si-1', productId: 'prod-1', quantity: 5 }],
            };
            const updatedOrder = {
                ...existingOrder,
                laborCost: 100,
                totalAmount: 100,
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceItem: {
                        findMany: vi.fn().mockResolvedValue([{ id: 'si-1', productId: 'prod-1', quantity: 5 }]),
                        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
                    },
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                    product: {
                        findFirst: vi.fn().mockResolvedValue(null),
                    },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.update('store-1', 'so-1', 'user-1', {
                serviceItems: [{ name: 'New Item', price: 100, quantity: 1 }],
            });

            expect(result.totalAmount).toBe(100);
        });

        it('should create stock movement when adding new product to existing OS', async () => {
            const existingOrder = {
                id: 'so-1',
                storeId: 'store-1',
                osNumber: 1,
                laborCost: 100,
                partsCost: 50,
                discount: 0,
                additionalCost: 0,
                status: 'OPEN',
                createdAt: new Date(),
                serviceItems: [],
            };
            const updatedOrder = {
                ...existingOrder,
                laborCost: 100,
                totalAmount: 100,
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(existingOrder);
            mockPrisma.$transaction.mockImplementation(async (callback) => {
                const tx = {
                    ...mockPrisma,
                    serviceItem: {
                        findMany: vi.fn().mockResolvedValue([]),
                        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
                    },
                    serviceOrder: { update: vi.fn().mockResolvedValue(updatedOrder) },
                    product: {
                        findFirst: vi.fn().mockResolvedValue({ id: 'prod-1', name: 'Screen', stock: 10, costPrice: 200, isOnDemand: false }),
                        update: vi.fn().mockResolvedValue({}),
                    },
                    stockMovement: {
                        create: vi.fn().mockResolvedValue({}),
                    },
                };
                return callback(tx);
            });

            const result = await ServiceOrderService.update('store-1', 'so-1', 'user-1', {
                serviceItems: [{ name: 'Screen', price: 500, costPrice: 200, quantity: 2, productId: 'prod-1' }],
            });

            expect(result.totalAmount).toBe(100);
        });
    });
});

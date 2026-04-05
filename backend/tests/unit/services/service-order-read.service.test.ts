/**
 * Unit tests for ServiceOrderReadService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    serviceOrder: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        findMany: vi.fn(),
        aggregate: vi.fn(),
    },
    client: {
        findFirst: vi.fn(),
    },
    $queryRaw: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { ServiceOrderReadService } from '../../../src/modules/service-orders/service-order-read.service.js';

describe('ServiceOrderReadService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getById', () => {
        it('should return order with enriched client data', async () => {
            const mockOrder = {
                id: 'os-1',
                osNumber: 123,
                clientId: 'client-1',
                status: 'OPEN',
                client: { id: 'client-1', name: 'John', phone: '119999' },
            };
            const mockAggregate = {
                _count: 5,
                _sum: { totalAmount: 10000, paidAmount: 8000 },
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(mockOrder);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue(mockAggregate);

            const result = await ServiceOrderReadService.getById('store-1', 'os-1');

            expect(result.id).toBe('os-1');
            expect(result.client.osCount).toBe(5);
            expect(result.client.isRecurrent).toBe(true);
            expect(result.client.isDefaulter).toBe(true); // 10000 - 8000 = 2000 unpaid
        });

        it('should throw NotFoundError when order not found', async () => {
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderReadService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Service Order');
        });

        it('should handle client with no other orders', async () => {
            const mockOrder = {
                id: 'os-1',
                clientId: 'client-1',
                client: { id: 'client-1', name: 'John' },
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(mockOrder);
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({
                _count: 1,
                _sum: { totalAmount: 1000, paidAmount: 1000 },
            });

            const result = await ServiceOrderReadService.getById('store-1', 'os-1');

            expect(result.client.osCount).toBe(1);
            expect(result.client.isRecurrent).toBe(false);
            expect(result.client.isDefaulter).toBe(false);
        });

        it('should call findFirst with correct parameters', async () => {
            mockPrisma.serviceOrder.findFirst.mockResolvedValue({
                id: 'os-1',
                client: {},
            });
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _count: 0, _sum: {} });

            await ServiceOrderReadService.getById('store-1', 'os-1');

            expect(mockPrisma.serviceOrder.findFirst).toHaveBeenCalledWith({
                where: { id: 'os-1', storeId: 'store-1' },
                include: {
                    client: true,
                    technician: { select: { id: true, name: true, role: true } },
                    statusHistory: { orderBy: { createdAt: 'asc' } },
                    payments: { orderBy: { createdAt: 'desc' } },
                    photos: { orderBy: { createdAt: 'asc' } },
                    serviceItems: { orderBy: { createdAt: 'asc' } },
                },
            });
        });

        it('should handle order without clientId', async () => {
            const mockOrder = {
                id: 'os-1',
                clientId: null,
                client: { id: null, name: 'Anonymous' },
            };

            mockPrisma.serviceOrder.findFirst.mockResolvedValue(mockOrder);

            const result = await ServiceOrderReadService.getById('store-1', 'os-1');

            expect(result.client).toBeDefined();
            expect(mockPrisma.serviceOrder.aggregate).not.toHaveBeenCalled();
        });
    });

    describe('getByPortalToken', () => {
        it('should return limited order data for portal access', async () => {
            const mockClient = { id: 'client-1', portalToken: 'token123' };
            const mockOrder = {
                id: 'os-1',
                osNumber: 456,
                status: 'COMPLETED',
                createdAt: new Date(),
                completedAt: new Date(),
                deviceBrand: 'Apple',
                deviceModel: 'iPhone 13',
                defect: 'Screen broken',
                technician: { name: 'Tech John' },
                serviceItems: [
                    { name: 'Screen repair', quantity: 1, price: 500 },
                ],
            };

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(mockOrder);

            const result = await ServiceOrderReadService.getByPortalToken('os-1', 'token123');

            expect(result.id).toBe('os-1');
            expect(result.osNumber).toBe(456);
            expect(result.technicianName).toBe('Tech John');
            expect(result.items).toHaveLength(1);
        });

        it('should throw NotFoundError for invalid token', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderReadService.getByPortalToken('os-1', 'invalid-token'))
                .rejects.toThrow('Token inválido');
        });

        it('should throw NotFoundError when order not found for client', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1', portalToken: 'valid-token' });
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(null);

            await expect(ServiceOrderReadService.getByPortalToken('nonexistent', 'valid-token'))
                .rejects.toThrow('Ordem de Serviço não encontrada');
        });
    });

    describe('getByPublicToken', () => {
        it('should return order with public token', async () => {
            const mockRawResults = [{ id: 'os-1', storeId: 'store-1' }];
            const mockOrder = {
                id: 'os-1',
                storeId: 'store-1',
                osNumber: 789,
                status: 'IN_REPAIR',
                clientId: 'client-1',
                statusHistory: [{ toStatus: 'IN_REPAIR', createdAt: new Date(), notes: null }],
                store: { name: 'Store A', phone: '119999', address: '123 Main St' },
                client: { id: 'client-1', name: 'Maria', cpfCnpj: '12345678900', phone: '118888' },
                photos: [],
                serviceItems: [{ id: 'item-1', name: 'Repair', price: 200, quantity: 1, warrantyDays: 90 }],
                payments: [{ id: 'p-1', amount: 200, method: 'CREDIT_CARD', createdAt: new Date() }],
                warranties: [{ id: 'w-1', type: 'SERVICE', status: 'ACTIVE', endDate: new Date('2026-12-31'), createdAt: new Date() }],
                technician: { name: 'Tech Joe' },
            };
            const mockClientHistory = [
                { osNumber: 101, deviceModel: 'iPhone 12', status: 'COMPLETED', totalAmount: 300, createdAt: new Date(), publicToken: 'token1', warranties: [] },
            ];

            mockPrisma.$queryRaw.mockResolvedValueOnce(mockRawResults);
            mockPrisma.serviceOrder.findUnique.mockResolvedValue(mockOrder);
            mockPrisma.serviceOrder.findMany.mockResolvedValue(mockClientHistory);

            const result = await ServiceOrderReadService.getByPublicToken('public-token-123');

            expect(result.id).toBe('os-1');
            expect(result.client.name).toBe('Maria');
            expect(result.store.name).toBe('Store A');
            expect(result.clientHistory).toHaveLength(1);
        });

        it('should throw NotFoundError for invalid public token', async () => {
            mockPrisma.$queryRaw.mockResolvedValueOnce([]);

            await expect(ServiceOrderReadService.getByPublicToken('invalid-token'))
                .rejects.toThrow('Service Order');
        });

        it('should handle order without client history', async () => {
            const mockRawResults = [{ id: 'os-1', storeId: 'store-1' }];
            const mockOrder = {
                id: 'os-1',
                storeId: 'store-1',
                osNumber: 999,
                status: 'COMPLETED',
                clientId: 'client-1',
                statusHistory: [],
                store: { name: 'Store B', phone: null, address: null },
                client: { id: 'client-1', name: 'Joao', cpfCnpj: null, phone: null },
                photos: [],
                serviceItems: [],
                payments: [],
                warranties: [],
                technician: null,
            };

            mockPrisma.$queryRaw.mockResolvedValueOnce(mockRawResults);
            mockPrisma.serviceOrder.findUnique.mockResolvedValue(mockOrder);
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);

            const result = await ServiceOrderReadService.getByPublicToken('valid-token');

            expect(result.clientHistory).toHaveLength(0);
            expect(result.warranties).toHaveLength(0);
        });
    });
});

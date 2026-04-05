/**
 * Unit tests for ClientService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    client: {
        findMany: vi.fn(),
        count: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
    },
    serviceOrder: {
        findMany: vi.fn(),
    },
    sale: {
        findMany: vi.fn(),
    },
    clientInteraction: {
        findMany: vi.fn(),
    },
    $transaction: vi.fn((cb) => cb(mockPrisma)),
}));

const mockCacheService = vi.hoisted(() => ({
    buildCacheKey: vi.fn().mockReturnValue('cache-key'),
    getCache: vi.fn().mockResolvedValue(null),
    setCache: vi.fn().mockResolvedValue(undefined),
    invalidateCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../src/config/database.js', () => ({ prisma: mockPrisma }));
vi.mock('../../../src/services/cache.service.js', () => ({
    cacheService: mockCacheService,
    default: mockCacheService,
}));
vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: { log: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../../../src/services/client-health.service.js', () => ({
    ClientHealthService: {
        updateClientHealth: vi.fn().mockResolvedValue(undefined),
        calculateScore: vi.fn().mockReturnValue(100),
    },
}));

import { ClientService } from '../../../src/modules/clients/client.service.js';

describe('ClientService', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    describe('list', () => {
        it('should return paginated clients', async () => {
            const mockClients = [
                {
                    id: 'client-1',
                    name: 'João',
                    email: 'joao@test.com',
                    storeId: 'store-1',
                    isActive: true,
                    deletedAt: null,
                    serviceOrders: [],
                    _count: { serviceOrders: 0 }
                },
            ];
            mockPrisma.client.findMany.mockResolvedValue(mockClients);
            mockPrisma.client.count.mockResolvedValue(1);

            const result = await ClientService.list('store-1', { page: 1, limit: 20 });

            expect(result.data).toHaveLength(1);
            expect(result.pagination.total).toBe(1);
        });

        it('should include service order count', async () => {
            mockPrisma.client.findMany.mockResolvedValue([
                {
                    id: 'client-1',
                    name: 'João',
                    serviceOrders: [],
                    _count: { serviceOrders: 5 }
                },
            ]);
            mockPrisma.client.count.mockResolvedValue(1);

            const result = await ClientService.list('store-1', { page: 1, limit: 20 });

            expect(result.data[0].totalOrders).toBe(5);
        });

        it('should filter by active status', async () => {
            mockPrisma.client.findMany.mockResolvedValue([]);
            mockPrisma.client.count.mockResolvedValue(0);

            await ClientService.list('store-1', { page: 1, limit: 20, status: 'active' });

            expect(mockPrisma.client.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ isActive: true, deletedAt: null })
                })
            );
        });

        it('should filter by inactive status', async () => {
            mockPrisma.client.findMany.mockResolvedValue([]);
            mockPrisma.client.count.mockResolvedValue(0);

            await ClientService.list('store-1', { page: 1, limit: 20, status: 'inactive' });

            expect(mockPrisma.client.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ isActive: false, deletedAt: null })
                })
            );
        });

        it('should search by name, email, phone, cpfCnpj', async () => {
            mockPrisma.client.findMany.mockResolvedValue([]);
            mockPrisma.client.count.mockResolvedValue(0);

            await ClientService.list('store-1', { page: 1, limit: 20, search: 'João' });

            expect(mockPrisma.client.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.any(Array)
                    })
                })
            );
        });

        it('should return cached result when available', async () => {
            const cachedResult = { data: [{ id: 'cached' }], pagination: { total: 1 } };
            mockCacheService.getCache.mockResolvedValueOnce(cachedResult);

            const result = await ClientService.list('store-1', { page: 1, limit: 20 });

            expect(result.data[0].id).toBe('cached');
            expect(mockPrisma.client.findMany).not.toHaveBeenCalled();
        });

        it('should exclude deleted clients', async () => {
            mockPrisma.client.findMany.mockResolvedValue([]);
            mockPrisma.client.count.mockResolvedValue(0);

            await ClientService.list('store-1', { page: 1, limit: 20 });

            expect(mockPrisma.client.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ deletedAt: null })
                })
            );
        });
    });

    describe('create', () => {
        it('should create client without cpfCnpj', async () => {
            mockPrisma.client.create.mockResolvedValue({ id: 'new-client', name: 'João' });

            const result = await ClientService.create('store-1', { name: 'João' });

            expect(result.id).toBe('new-client');
        });

        it('should create client with cpfCnpj', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);
            mockPrisma.client.create.mockResolvedValue({ id: 'new-client', name: 'Maria' });

            const result = await ClientService.create('store-1', { name: 'Maria', cpfCnpj: '12345678900' });

            expect(result.name).toBe('Maria');
        });

        it('should throw ConflictError when cpfCnpj already exists', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'existing' });

            await expect(ClientService.create('store-1', { name: 'João', cpfCnpj: '12345678900' }))
                .rejects.toThrow();
        });

        it('should convert birthDate to Date object', async () => {
            mockPrisma.client.create.mockResolvedValue({ id: 'new-client' });

            await ClientService.create('store-1', { name: 'João', birthDate: '1990-05-15' });

            expect(mockPrisma.client.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        birthDate: expect.any(Date)
                    })
                })
            );
        });

        it('should invalidate cache after creation', async () => {
            mockPrisma.client.create.mockResolvedValue({ id: 'new-client' });

            await ClientService.create('store-1', { name: 'João' });

            expect(mockCacheService.invalidateCache).toHaveBeenCalledWith('v1:store-1:client-list:*');
        });
    });

    describe('getById', () => {
        it('should return client with metrics', async () => {
            const mockClient = {
                id: 'client-1',
                name: 'João',
                storeId: 'store-1',
                deletedAt: null,
                serviceOrders: [
                    { id: 'os-1', status: 'DELIVERED', totalAmount: 50000, paidAmount: 50000, createdAt: new Date() },
                    { id: 'os-2', status: 'REPAIRING', totalAmount: 30000, paidAmount: 10000, createdAt: new Date() },
                ],
                sales: [
                    { id: 'sale-1', netAmount: 20000, status: 'COMPLETED', createdAt: new Date() },
                ],
                healthScore: 80,
                healthStatus: 'healthy',
            };
            mockPrisma.client.findFirst.mockResolvedValue(mockClient);

            const result = await ClientService.getById('store-1', 'client-1');

            expect(result.id).toBe('client-1');
            expect(result.metrics).toBeDefined();
            expect(result.metrics.totalOrders).toBe(3);
        });

        it('should throw NotFoundError when client not found', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);

            await expect(ClientService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Client');
        });

        it('should update client health before fetching', async () => {
            const { ClientHealthService } = await import('../../../src/services/client-health.service.js');
            mockPrisma.client.findFirst.mockResolvedValue({
                id: 'client-1', name: 'João', serviceOrders: [], sales: [], deletedAt: null
            });

            await ClientService.getById('store-1', 'client-1');

            expect(ClientHealthService.updateClientHealth).toHaveBeenCalledWith('store-1', 'client-1');
        });

        it('should calculate metrics correctly for premium client', async () => {
            const mockClient = {
                id: 'client-1',
                name: 'Premium Client',
                deletedAt: null,
                serviceOrders: Array(5).fill({ status: 'DELIVERED', totalAmount: 100000, paidAmount: 100000, createdAt: new Date() }),
                sales: [],
            };
            mockPrisma.client.findFirst.mockResolvedValue(mockClient);

            const result = await ClientService.getById('store-1', 'client-1');

            expect(result.metrics.score).toBe('premium');
            expect(result.metrics.totalRevenue).toBe(500000);
        });

        it('should calculate metrics correctly for at-risk client', async () => {
            const mockClient = {
                id: 'client-1',
                name: 'Risk Client',
                deletedAt: null,
                serviceOrders: [{ status: 'DELIVERED', totalAmount: 50000, paidAmount: 0, createdAt: new Date() }],
                sales: [],
            };
            mockPrisma.client.findFirst.mockResolvedValue(mockClient);

            const result = await ClientService.getById('store-1', 'client-1');

            expect(result.metrics.score).toBe('risk');
            expect(result.metrics.pendingAmount).toBe(50000);
        });

        it('should handle client with no activity', async () => {
            const mockClient = {
                id: 'client-1',
                name: 'New Client',
                deletedAt: null,
                serviceOrders: [],
                sales: [],
            };
            mockPrisma.client.findFirst.mockResolvedValue(mockClient);

            const result = await ClientService.getById('store-1', 'client-1');

            expect(result.metrics.daysSinceLastVisit).toBeNull();
        });
    });

    describe('update', () => {
        it('should update client data', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1', name: 'João' });
            mockPrisma.client.update.mockResolvedValue({ id: 'client-1', name: 'João Silva' });

            const result = await ClientService.update('store-1', 'client-1', { name: 'João Silva' });

            expect(result.name).toBe('João Silva');
        });

        it('should throw NotFoundError when client not found', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);

            await expect(ClientService.update('store-1', 'nonexistent', { name: 'Test' }))
                .rejects.toThrow('Client');
        });

        it('should throw ConflictError when cpfCnpj already exists', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1', cpfCnpj: '12345678900' });
            mockPrisma.client.findFirst.mockResolvedValueOnce({ id: 'client-1', cpfCnpj: '12345678900' })
                .mockResolvedValueOnce({ id: 'other-client' });

            await expect(ClientService.update('store-1', 'client-1', { cpfCnpj: '99999999999' }))
                .rejects.toThrow();
        });

        it('should convert birthDate when updating', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1' });
            mockPrisma.client.update.mockResolvedValue({ id: 'client-1' });

            await ClientService.update('store-1', 'client-1', { birthDate: '1995-10-20' });

            expect(mockPrisma.client.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ birthDate: expect.any(Date) })
                })
            );
        });

        it('should invalidate cache after update', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1' });
            mockPrisma.client.update.mockResolvedValue({ id: 'client-1' });

            await ClientService.update('store-1', 'client-1', { name: 'Updated' });

            expect(mockCacheService.invalidateCache).toHaveBeenCalledWith('v1:store-1:client-list:*');
            expect(mockCacheService.invalidateCache).toHaveBeenCalledWith('v1:store-1:client-detail:*');
        });
    });

    describe('anonymize', () => {
        it('should throw NotFoundError when client not found', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);

            await expect(ClientService.anonymize('store-1', 'nonexistent', 'admin-1', 'LGPD request'))
                .rejects.toThrow('Client');
        });

        it('should anonymize client data', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({
                id: 'client-1',
                name: 'João',
                email: 'joao@test.com',
                storeId: 'store-1',
            });
            mockPrisma.client.update.mockResolvedValue({ id: 'client-1' });

            await ClientService.anonymize('store-1', 'client-1', 'admin-1', 'LGPD request');

            expect(mockPrisma.client.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ id: 'client-1', storeId: 'store-1' }),
                    data: expect.objectContaining({
                        name: expect.stringContaining('[ANONYMIZED-'),
                        email: expect.stringContaining('@lgpd.deleted'),
                        deletedAt: expect.any(Date),
                    })
                })
            );
        });
    });

    describe('exportClientData', () => {
        it('should throw NotFoundError when client not found', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);

            await expect(ClientService.exportClientData('store-1', 'nonexistent', 'admin-1'))
                .rejects.toThrow('Client');
        });

        it('should export client data with all related records', async () => {
            const mockClient = {
                id: 'client-1',
                name: 'João',
                email: 'joao@test.com',
                phone: '11999999999',
                storeId: 'store-1',
                createdAt: new Date(),
                updatedAt: new Date(),
            };
            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.warranty = { findMany: vi.fn().mockResolvedValue([]) };
            mockPrisma.clientInteraction.findMany.mockResolvedValue([]);

            const result = await ClientService.exportClientData('store-1', 'client-1', 'admin-1');

            expect(result).toHaveProperty('meta');
            expect(result).toHaveProperty('clientData');
            expect(result).toHaveProperty('serviceOrders');
        });

        it('should include service orders in export', async () => {
            const mockClient = {
                id: 'client-1', name: 'João', storeId: 'store-1', createdAt: new Date(), updatedAt: new Date(),
            };
            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.serviceOrder.findMany.mockResolvedValue([
                { id: 'os-1', osNumber: 101, status: 'DELIVERED', totalAmount: 50000, paidAmount: 50000 },
            ]);
            mockPrisma.sale.findMany.mockResolvedValue([]);
            mockPrisma.warranty = { findMany: vi.fn().mockResolvedValue([]) };
            mockPrisma.clientInteraction.findMany.mockResolvedValue([]);

            const result: any = await ClientService.exportClientData('store-1', 'client-1', 'admin-1');

            expect(result.serviceOrders).toHaveLength(1);
            expect(result.serviceOrders[0].osNumber).toBe(101);
        });

        it('should include sales in export', async () => {
            const mockClient = {
                id: 'client-1', name: 'João', storeId: 'store-1', createdAt: new Date(), updatedAt: new Date(),
            };
            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.sale.findMany.mockResolvedValue([
                { id: 'sale-1', number: 50, netAmount: 30000, status: 'COMPLETED' },
            ]);
            mockPrisma.warranty = { findMany: vi.fn().mockResolvedValue([]) };
            mockPrisma.clientInteraction.findMany.mockResolvedValue([]);

            const result: any = await ClientService.exportClientData('store-1', 'client-1', 'admin-1');

            expect(result.sales).toHaveLength(1);
            expect(result.sales[0].number).toBe(50);
        });
    });
});
/**
 * Unit tests for ClientService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    client: {
        findMany: vi.fn(),
        count: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
    },
    $transaction: vi.fn(),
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

import { ClientService } from '../../../src/modules/clients/client.service.js';

describe('ClientService', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    describe('list', () => {
        it('should return paginated clients with metrics', async () => {
            const mockClients = [{
                id: 'client-1', name: 'João', email: 'joao@test.com',
                phone: '1199999999', cpfCnpj: '12345678900', isActive: true,
                deletedAt: null, _count: { serviceOrders: 5 },
                serviceOrders: [{ id: 'os-1', status: 'IN_REPAIR' }]
            }];

            mockPrisma.client.findMany.mockResolvedValue(mockClients);
            mockPrisma.client.count.mockResolvedValue(1);

            const result = await ClientService.list('store-1', { page: 1, limit: 50 });

            expect(result.data).toHaveLength(1);
            expect(result.data[0].totalOrders).toBe(5);
            expect(result.data[0].openOrders).toBe(1);
            expect(result.pagination.total).toBe(1);
        });

        it('should return cached result when available', async () => {
            const cachedResult = { data: [{ id: 'cached' }], pagination: { total: 1 } };
            mockCacheService.getCache.mockResolvedValueOnce(cachedResult);

            const result = await ClientService.list('store-1', { page: 1, limit: 50 });

            expect(result.data[0].id).toBe('cached');
            expect(mockPrisma.client.findMany).not.toHaveBeenCalled();
        });

        it('should filter by search term', async () => {
            mockPrisma.client.findMany.mockResolvedValue([]);
            mockPrisma.client.count.mockResolvedValue(0);

            await ClientService.list('store-1', { page: 1, limit: 50, search: 'João' });

            expect(mockPrisma.client.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            expect.objectContaining({ name: expect.any(Object) })
                        ])
                    })
                })
            );
        });

        it('should filter by status (active/inactive)', async () => {
            mockPrisma.client.findMany.mockResolvedValue([]);
            mockPrisma.client.count.mockResolvedValue(0);

            await ClientService.list('store-1', { page: 1, limit: 50, status: 'active' });

            expect(mockPrisma.client.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ isActive: true })
                })
            );
        });
    });

    describe('create', () => {
        it('should throw ConflictError when CPF/CNPJ already exists', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'existing' });

            await expect(ClientService.create('store-1', { name: 'João', cpfCnpj: '12345678900' }))
                .rejects.toThrow('CPF/CNPJ');
        });

        it('should create client with valid data', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);
            mockPrisma.client.create.mockResolvedValue({ id: 'new-client', name: 'João' });

            const result = await ClientService.create('store-1', { name: 'João', email: 'joao@test.com' });

            expect(result.id).toBe('new-client');
        });
    });

    describe('update', () => {
        it('should update client data', async () => {
            mockPrisma.client.findFirst.mockResolvedValue({ id: 'client-1', name: 'João' });
            mockPrisma.client.update.mockResolvedValue({ id: 'client-1', name: 'João Silva' });

            const result = await ClientService.update('store-1', 'client-1', { name: 'João Silva' });

            expect(result.name).toBe('João Silva');
        });
    });
});

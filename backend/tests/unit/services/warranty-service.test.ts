/**
 * Unit tests for WarrantyService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    warranty: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        count: vi.fn(),
        update: vi.fn(),
    },
    client: {
        findFirst: vi.fn(),
    },
    $transaction: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/modules/warranty_engine/engines/expiration.engine.js', () => ({
    ExpirationEngine: {
        processExpirations: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('../../../src/modules/warranty_engine/engines/metrics.engine.js', () => ({
    MetricsEngine: {
        getDashboardMetrics: vi.fn().mockResolvedValue({ total: 0, active: 0, expiring: 0 }),
    },
}));

vi.mock('../../../src/modules/warranty_engine/engines/creation.engine.js', () => ({
    CreationEngine: {
        create: vi.fn(),
    },
}));

vi.mock('../../../src/modules/warranty_engine/engines/claims.engine.js', () => ({
    ClaimsEngine: {
        addClaim: vi.fn(),
    },
}));

import { WarrantyService } from '../../../src/modules/warranty_engine/services/warranty.service.js';

describe('WarrantyService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('list', () => {
        it('should list warranties with pagination', async () => {
            const futureDate = new Date();
            futureDate.setDate(futureDate.getDate() + 30);

            const mockWarranties = [
                { id: 'w-1', description: 'Warranty 1', endDate: futureDate, status: 'ACTIVE' },
                { id: 'w-2', description: 'Warranty 2', endDate: futureDate, status: 'ACTIVE' },
            ];

            mockPrisma.warranty.findMany.mockResolvedValue(mockWarranties);
            mockPrisma.warranty.count.mockResolvedValue(2);

            const result = await WarrantyService.list('store-1', 1, 10, {});

            expect(result.warranties).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should filter by status', async () => {
            mockPrisma.warranty.findMany.mockResolvedValue([]);
            mockPrisma.warranty.count.mockResolvedValue(0);

            await WarrantyService.list('store-1', 1, 10, { status: 'ACTIVE' });

            expect(mockPrisma.warranty.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ status: 'ACTIVE' })
                })
            );
        });

        it('should search by client name or description', async () => {
            mockPrisma.warranty.findMany.mockResolvedValue([]);
            mockPrisma.warranty.count.mockResolvedValue(0);

            await WarrantyService.list('store-1', 1, 10, { search: 'test' });

            expect(mockPrisma.warranty.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { client: { name: { contains: 'test', mode: 'insensitive' } } }
                        ])
                    })
                })
            );
        });

        it('should call ExpirationEngine.processExpirations', async () => {
            mockPrisma.warranty.findMany.mockResolvedValue([]);
            mockPrisma.warranty.count.mockResolvedValue(0);

            await WarrantyService.list('store-1', 1, 10, {});

            const { ExpirationEngine } = await import('../../../src/modules/warranty_engine/engines/expiration.engine.js');
            expect(ExpirationEngine.processExpirations).toHaveBeenCalledWith('store-1');
        });

        it('should filter by date range', async () => {
            mockPrisma.warranty.findMany.mockResolvedValue([]);
            mockPrisma.warranty.count.mockResolvedValue(0);

            await WarrantyService.list('store-1', 1, 10, {
                startDate: '2026-01-01',
                endDate: '2026-03-31'
            });

            expect(mockPrisma.warranty.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        createdAt: expect.objectContaining({
                            gte: expect.any(Date),
                            lte: expect.any(Date)
                        })
                    })
                })
            );
        });

        it('should filter by clientId', async () => {
            mockPrisma.warranty.findMany.mockResolvedValue([]);
            mockPrisma.warranty.count.mockResolvedValue(0);

            await WarrantyService.list('store-1', 1, 10, { clientId: 'client-123' });

            expect(mockPrisma.warranty.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ clientId: 'client-123' })
                })
            );
        });
    });

    describe('getById', () => {
        it('should return warranty when found', async () => {
            const mockWarranty = {
                id: 'w-1',
                description: 'Warranty 1',
                client: { name: 'John' }
            };
            mockPrisma.warranty.findFirst.mockResolvedValue(mockWarranty);

            const result = await WarrantyService.getById('store-1', 'w-1');

            expect(result).toEqual(mockWarranty);
        });

        it('should throw error when warranty not found', async () => {
            mockPrisma.warranty.findFirst.mockResolvedValue(null);

            await expect(WarrantyService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Garantia não encontrada');
        });
    });

    describe('updateStatus', () => {
        it('should update warranty status', async () => {
            const mockWarranty = {
                id: 'w-1',
                status: 'ACTIVE',
                notes: null
            };
            const updatedWarranty = {
                id: 'w-1',
                status: 'EXPIRED',
                notes: null
            };
            mockPrisma.warranty.findFirst.mockResolvedValue(mockWarranty);
            mockPrisma.warranty.update.mockResolvedValue(updatedWarranty);

            const result = await WarrantyService.updateStatus('store-1', 'w-1', 'EXPIRED');

            expect(result.status).toBe('EXPIRED');
            expect(mockPrisma.warranty.update).toHaveBeenCalledWith({
                where: { id: 'w-1', storeId: 'store-1' },
                data: { status: 'EXPIRED', notes: null }
            });
        });

        it('should append notes to existing notes', async () => {
            const mockWarranty = {
                id: 'w-1',
                status: 'ACTIVE',
                notes: 'Existing notes'
            };
            const updatedWarranty = {
                id: 'w-1',
                status: 'INACTIVE',
                notes: 'Existing notes\n\n2026-04-02T00:00:00.000Z: New note'
            };
            mockPrisma.warranty.findFirst.mockResolvedValue(mockWarranty);
            mockPrisma.warranty.update.mockResolvedValue(updatedWarranty);

            const result = await WarrantyService.updateStatus('store-1', 'w-1', 'INACTIVE', 'New note');

            expect(result.status).toBe('INACTIVE');
            expect(mockPrisma.warranty.update).toHaveBeenCalled();
        });

        it('should throw error when warranty not found', async () => {
            mockPrisma.warranty.findFirst.mockResolvedValue(null);

            await expect(WarrantyService.updateStatus('store-1', 'nonexistent', 'EXPIRED'))
                .rejects.toThrow('Garantia não encontrada');
        });
    });

    describe('getByPortalToken', () => {
        it('should return warranties for valid token', async () => {
            const now = new Date();
            const futureDate = new Date();
            futureDate.setDate(futureDate.getDate() + 30);

            const mockClient = {
                id: 'client-1',
                storeId: 'store-1',
                name: 'John',
                email: 'john@test.com',
                phone: '123456',
                portalToken: 'valid-token'
            };

            const mockWarranties = [
                { id: 'w-1', status: 'ACTIVE', type: 'EXTENDED', endDate: futureDate, product: { name: 'Product 1' }, serviceOrder: { id: 'so-1', osNumber: 1, status: 'COMPLETED', createdAt: now } },
                { id: 'w-2', status: 'EXPIRED', type: 'LEGAL', endDate: new Date('2025-01-01'), product: { name: 'Product 2' }, serviceOrder: null },
            ];

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.warranty.findMany.mockResolvedValue(mockWarranties);

            const result = await WarrantyService.getByPortalToken('valid-token');

            expect(result.client.name).toBe('John');
            expect(result.active).toHaveLength(1);
            expect(result.history).toHaveLength(1);
            expect(result.active[0].id).toBe('w-1');
            expect(result.history[0].id).toBe('w-2');
        });

        it('should throw error when token is empty', async () => {
            await expect(WarrantyService.getByPortalToken(''))
                .rejects.toThrow('Token requerido');
        });

        it('should throw error when token is invalid', async () => {
            mockPrisma.client.findFirst.mockResolvedValue(null);

            await expect(WarrantyService.getByPortalToken('invalid-token'))
                .rejects.toThrow('Token inválido');
        });

        it('should calculate daysRemaining correctly', async () => {
            const now = new Date();
            const futureDate = new Date();
            futureDate.setDate(futureDate.getDate() + 10);

            const mockClient = {
                id: 'client-1',
                storeId: 'store-1',
                name: 'John',
                email: 'john@test.com',
                phone: '123456',
                portalToken: 'valid-token'
            };

            const mockWarranties = [
                { id: 'w-1', status: 'ACTIVE', type: 'EXTENDED', endDate: futureDate, product: { name: 'Product 1' }, serviceOrder: { id: 'so-1', osNumber: 1, status: 'COMPLETED', createdAt: now } },
            ];

            mockPrisma.client.findFirst.mockResolvedValue(mockClient);
            mockPrisma.warranty.findMany.mockResolvedValue(mockWarranties);

            const result = await WarrantyService.getByPortalToken('valid-token');

            expect(result.active[0].daysRemaining).toBe(10);
        });
    });

    describe('create', () => {
        it('should create a warranty via CreationEngine', async () => {
            const mockWarranty = {
                id: 'w-1',
                storeId: 'store-1',
                clientId: 'client-1',
                productId: 'product-1',
                status: 'ACTIVE',
                type: 'EXTENDED'
            };

            const { CreationEngine } = await import('../../../src/modules/warranty_engine/engines/creation.engine.js');
            CreationEngine.create.mockResolvedValue(mockWarranty);

            const result = await WarrantyService.create('store-1', {
                clientId: 'client-1',
                productId: 'product-1',
                type: 'EXTENDED',
                startDate: new Date(),
                endDate: new Date()
            });

            expect(result).toEqual(mockWarranty);
            expect(CreationEngine.create).toHaveBeenCalledWith('store-1', expect.any(Object));
        });
    });

    describe('claim', () => {
        it('should process a warranty claim via ClaimsEngine', async () => {
            const mockClaim = {
                id: 'claim-1',
                warrantyId: 'w-1',
                status: 'APPROVED'
            };

            const { ClaimsEngine } = await import('../../../src/modules/warranty_engine/engines/claims.engine.js');
            ClaimsEngine.addClaim.mockResolvedValue(mockClaim);

            const result = await WarrantyService.claim('store-1', 'w-1', {
                description: 'Test claim',
                technicianId: 'tech-1'
            });

            expect(result).toEqual(mockClaim);
            expect(ClaimsEngine.addClaim).toHaveBeenCalledWith('store-1', 'w-1', expect.any(Object));
        });
    });
});

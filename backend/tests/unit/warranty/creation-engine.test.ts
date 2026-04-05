/**
 * Unit tests for CreationEngine (warranty_engine)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    warranty: {
        findFirst: vi.fn(),
        create: vi.fn(),
    },
    serviceOrder: {
        findFirst: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { CreationEngine } from '../../../src/modules/warranty_engine/engines/creation.engine.js';

describe('CreationEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('create', () => {
        beforeEach(() => {
            // Reset mocks before each test
            mockPrisma.warranty.findFirst.mockReset();
            mockPrisma.warranty.create.mockReset();
            mockPrisma.serviceOrder.findFirst.mockReset();
        });

        it('should create warranty when no existing warranty found', async () => {
            mockPrisma.warranty.findFirst.mockResolvedValue(null);
            mockPrisma.warranty.create.mockResolvedValue({
                id: 'w-1',
                storeId: 'store-1',
                type: 'SERVICE',
                status: 'ACTIVE'
            });

            const result = await CreationEngine.create('store-1', {
                type: 'SERVICE',
                clientId: 'client-1',
                description: 'Warranty for repair'
            });

            expect(result.id).toBe('w-1');
            expect(mockPrisma.warranty.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    type: 'SERVICE',
                    clientId: 'client-1',
                    description: 'Warranty for repair',
                    status: 'ACTIVE'
                })
            });
        });

        it('should return existing warranty when serviceOrderId already has warranty', async () => {
            const existingWarranty = { id: 'w-1', serviceOrderId: 'os-1' };
            mockPrisma.warranty.findFirst.mockResolvedValue(existingWarranty);

            const result = await CreationEngine.create('store-1', {
                type: 'SERVICE',
                clientId: 'client-1',
                serviceOrderId: 'os-1',
                description: 'Duplicate warranty'
            });

            expect(result.id).toBe('w-1');
            expect(mockPrisma.warranty.create).not.toHaveBeenCalled();
        });

        it('should return existing warranty when saleId already has warranty', async () => {
            const existingWarranty = { id: 'w-2', saleId: 'sale-1' };
            // Only one findFirst call - when saleId is provided but serviceOrderId is not
            mockPrisma.warranty.findFirst.mockResolvedValueOnce(existingWarranty);

            const result = await CreationEngine.create('store-1', {
                type: 'SALE',
                clientId: 'client-1',
                saleId: 'sale-1',
                description: 'Duplicate warranty'
            });

            expect(result.id).toBe('w-2');
            expect(mockPrisma.warranty.create).not.toHaveBeenCalled();
        });

        it('should create warranty with optional fields', async () => {
            mockPrisma.warranty.findFirst.mockResolvedValue(null);
            mockPrisma.warranty.create.mockResolvedValue({ id: 'w-1' });

            const startDate = new Date('2026-01-01');
            const endDate = new Date('2026-12-31');

            await CreationEngine.create('store-1', {
                type: 'SALE',
                clientId: 'client-1',
                serviceOrderId: 'os-1',
                saleId: 'sale-1',
                productId: 'product-1',
                description: 'Full warranty',
                startDate,
                endDate,
                notes: 'Customer requested extended warranty'
            });

            expect(mockPrisma.warranty.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    type: 'SALE',
                    clientId: 'client-1',
                    serviceOrderId: 'os-1',
                    saleId: 'sale-1',
                    productId: 'product-1',
                    description: 'Full warranty',
                    startDate,
                    endDate,
                    notes: 'Customer requested extended warranty',
                    status: 'ACTIVE'
                })
            });
        });

        it('should use current date when startDate not provided', async () => {
            mockPrisma.warranty.findFirst.mockResolvedValue(null);
            mockPrisma.warranty.create.mockResolvedValue({ id: 'w-1' });

            await CreationEngine.create('store-1', {
                type: 'SERVICE',
                clientId: 'client-1',
                description: 'Warranty without start date'
            });

            const createCall = mockPrisma.warranty.create.mock.calls[0][0];
            expect(createCall.data.startDate).toBeInstanceOf(Date);
        });
    });

    describe('fromServiceOrder', () => {
        it('should throw error when service order not found', async () => {
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(null);

            await expect(CreationEngine.fromServiceOrder('store-1', 'nonexistent'))
                .rejects.toThrow('Ordem de Serviço não encontrada');
        });

        it('should create warranty from service order', async () => {
            const mockOS = {
                id: 'os-1',
                osNumber: 101,
                clientId: 'client-1',
                client: { name: 'João' },
                deviceModel: 'iPhone 14',
                deliveredAt: new Date('2026-01-15'),
                warrantyDays: 90
            };
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(mockOS);
            mockPrisma.warranty.findFirst.mockResolvedValue(null);
            mockPrisma.warranty.create.mockResolvedValue({ id: 'w-1' });

            const result = await CreationEngine.fromServiceOrder('store-1', 'os-1');

            expect(result).toBeDefined();
            expect(mockPrisma.warranty.findFirst).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ serviceOrderId: 'os-1' })
                })
            );
            expect(mockPrisma.warranty.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    type: 'SERVICE',
                    clientId: 'client-1',
                    serviceOrderId: 'os-1',
                    description: expect.stringContaining('OS #101')
                })
            });
        });

        it('should use current date when deliveredAt is null', async () => {
            const mockOS = {
                id: 'os-1',
                osNumber: 102,
                clientId: 'client-1',
                client: { name: 'Maria' },
                deviceModel: 'Samsung S23',
                deliveredAt: null,
                warrantyDays: 90
            };
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(mockOS);
            mockPrisma.warranty.findFirst.mockResolvedValue(null);
            mockPrisma.warranty.create.mockResolvedValue({ id: 'w-1' });

            await CreationEngine.fromServiceOrder('store-1', 'os-1');

            const createCall = mockPrisma.warranty.create.mock.calls[0][0];
            // The startDate should be a recent date (either deliveredAt or now)
            expect(createCall.data.startDate).toBeInstanceOf(Date);
        });
    });
});

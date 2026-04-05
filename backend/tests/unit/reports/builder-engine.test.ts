/**
 * Unit tests for BuilderEngine
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    serviceOrder: {
        findMany: vi.fn(),
        count: vi.fn(),
        aggregate: vi.fn(),
    },
    sale: {
        findMany: vi.fn(),
        count: vi.fn(),
        aggregate: vi.fn(),
    },
    product: {
        findMany: vi.fn(),
        count: vi.fn(),
        aggregate: vi.fn(),
    },
    client: {
        findMany: vi.fn(),
        count: vi.fn(),
        aggregate: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { BuilderEngine } from '../../../src/modules/reports_engine/builder/builder.engine.js';

describe('BuilderEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('generateReport', () => {
        it('should generate report with basic filters', async () => {
            const mockData = [
                { id: 'so-1', status: 'COMPLETED', totalAmount: 1000 },
                { id: 'so-2', status: 'COMPLETED', totalAmount: 2000 },
            ];

            mockPrisma.serviceOrder.findMany.mockResolvedValue(mockData);
            mockPrisma.serviceOrder.count.mockResolvedValue(2);

            const result = await BuilderEngine.generateReport('store-1', {
                module: 'serviceOrder',
                fields: ['id', 'status', 'totalAmount'],
                filters: [{ field: 'status', operator: 'equals', value: 'COMPLETED' }],
            });

            expect(result.data).toHaveLength(2);
            expect(result.meta.total).toBe(2);
            expect(result.meta.module).toBe('serviceOrder');
        });

        it('should throw error for unsupported module', async () => {
            await expect(BuilderEngine.generateReport('store-1', {
                module: 'unsupported',
                fields: ['id'],
                filters: [],
            })).rejects.toThrow('Módulo de relatório não suportado');
        });

        it('should reject forbidden filter fields', async () => {
            await expect(BuilderEngine.generateReport('store-1', {
                module: 'serviceOrder',
                fields: ['id'],
                filters: [{ field: 'storeId', operator: 'equals', value: 'hacker' }],
            })).rejects.toThrow('Acesso negado ao campo protegido');
        });

        it('should reject non-allowed filter fields', async () => {
            await expect(BuilderEngine.generateReport('store-1', {
                module: 'serviceOrder',
                fields: ['id'],
                filters: [{ field: 'unknownField', operator: 'equals', value: 'test' }],
            })).rejects.toThrow('Campo não permitido');
        });

        it('should handle contains operator', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            await BuilderEngine.generateReport('store-1', {
                module: 'serviceOrder',
                fields: ['id'],
                filters: [{ field: 'status', operator: 'contains', value: 'COMPLET' }],
            });

            expect(mockPrisma.serviceOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        status: expect.objectContaining({ contains: 'COMPLET', mode: 'insensitive' })
                    })
                })
            );
        });

        it('should handle gt operator', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            await BuilderEngine.generateReport('store-1', {
                module: 'serviceOrder',
                fields: ['id'],
                filters: [{ field: 'totalAmount', operator: 'gt', value: '1000' }],
            });

            expect(mockPrisma.serviceOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        totalAmount: expect.objectContaining({ gt: 1000 })
                    })
                })
            );
        });

        it('should handle in operator with array', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            await BuilderEngine.generateReport('store-1', {
                module: 'serviceOrder',
                fields: ['id'],
                filters: [{ field: 'status', operator: 'in', value: ['COMPLETED', 'CANCELLED'] }],
            });

            expect(mockPrisma.serviceOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        status: expect.objectContaining({ in: ['COMPLETED', 'CANCELLED'] })
                    })
                })
            );
        });

        it('should handle cursor pagination', async () => {
            const mockData = Array(51).fill({ id: 'so-1' });
            mockPrisma.serviceOrder.findMany.mockResolvedValue(mockData);
            mockPrisma.serviceOrder.count.mockResolvedValue(100);

            const result = await BuilderEngine.generateReport('store-1', {
                module: 'serviceOrder',
                fields: ['id'],
                filters: [],
                cursor: 'so-50',
                take: 50,
            });

            expect(result.meta.hasNextPage).toBe(true);
            expect(result.meta.nextCursor).toBe('so-1');
            expect(result.data).toHaveLength(50);
        });

        it('should not have next page when data fits in page', async () => {
            const mockData = Array(5).fill({ id: 'so-1' });
            mockPrisma.serviceOrder.findMany.mockResolvedValue(mockData);
            mockPrisma.serviceOrder.count.mockResolvedValue(5);

            const result = await BuilderEngine.generateReport('store-1', {
                module: 'serviceOrder',
                fields: ['id'],
                filters: [],
                take: 50,
            });

            expect(result.meta.hasNextPage).toBe(false);
            expect(result.meta.nextCursor).toBeNull();
        });

        it('should skip fields not in allowed list', async () => {
            mockPrisma.serviceOrder.findMany.mockResolvedValue([]);
            mockPrisma.serviceOrder.count.mockResolvedValue(0);

            await BuilderEngine.generateReport('store-1', {
                module: 'serviceOrder',
                fields: ['id', 'status', 'FORBIDDEN_FIELD'],
                filters: [],
            });

            expect(mockPrisma.serviceOrder.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    select: expect.objectContaining({
                        id: true,
                        status: true,
                    })
                })
            );
        });
    });

    describe('aggregateData', () => {
        it('should aggregate data with _count metric', async () => {
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _count: { id: 10 } });

            const result = await BuilderEngine.aggregateData('store-1', {
                module: 'serviceOrder',
                metric: 'count',
                field: 'id',
                filters: [],
            });

            expect(result._count.id).toBe(10);
        });

        it('should throw error for unsupported module in aggregate', async () => {
            await expect(BuilderEngine.aggregateData('store-1', {
                module: 'unsupported',
                metric: 'count',
                field: 'id',
                filters: [],
            })).rejects.toThrow('Agregação não suportada');
        });

        it('should reject field not in allowed list for aggregation', async () => {
            await expect(BuilderEngine.aggregateData('store-1', {
                module: 'serviceOrder',
                metric: 'count',
                field: 'password',
                filters: [],
            })).rejects.toThrow('Campo não permitido para agregação');
        });

        it('should apply filters to aggregation', async () => {
            mockPrisma.serviceOrder.aggregate.mockResolvedValue({ _count: { id: 5 } });

            await BuilderEngine.aggregateData('store-1', {
                module: 'serviceOrder',
                metric: 'count',
                field: 'id',
                filters: [{ field: 'status', operator: 'equals', value: 'COMPLETED' }],
            });

            expect(mockPrisma.serviceOrder.aggregate).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        status: 'COMPLETED',
                        storeId: 'store-1'
                    })
                })
            );
        });
    });
});

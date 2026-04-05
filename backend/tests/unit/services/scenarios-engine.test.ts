/**
 * Unit tests for ScenariosEngine
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockTx = vi.hoisted(() => ({
    quoteScenario: {
        findMany: vi.fn(),
        deleteMany: vi.fn(),
        update: vi.fn(),
        create: vi.fn(),
    },
    quoteItem: {
        deleteMany: vi.fn(),
        createMany: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockTx,
}));

import { ScenariosEngine } from '../../../src/modules/quotes_engine/engines/scenarios.engine.js';

describe('ScenariosEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('syncScenarios', () => {
        it('should create new scenario when no id provided', async () => {
            const scenarios = [
                {
                    name: 'New Scenario',
                    isRecommended: true,
                    grossAmount: 1000,
                    discount: 0,
                    netAmount: 1000,
                    profit: 500,
                    margin: 50,
                    items: []
                }
            ];

            mockTx.quoteScenario.findMany.mockResolvedValue([]);
            mockTx.quoteScenario.create.mockResolvedValue({ id: 'new-scenario-1' });
            mockTx.quoteItem.deleteMany.mockResolvedValue({ count: 0 });

            await ScenariosEngine.syncScenarios(mockTx, 'quote-1', 'store-1', scenarios);

            expect(mockTx.quoteScenario.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    quoteId: 'quote-1',
                    storeId: 'store-1',
                    name: 'New Scenario',
                    isRecommended: true,
                    grossAmount: 1000,
                    netAmount: 1000,
                })
            });
        });

        it('should update existing scenario when id provided', async () => {
            const scenarios = [
                {
                    id: 'existing-scenario-1',
                    name: 'Updated Scenario',
                    isRecommended: false,
                    grossAmount: 2000,
                    discount: 100,
                    netAmount: 1900,
                    profit: 800,
                    margin: 42,
                    items: []
                }
            ];

            mockTx.quoteScenario.findMany.mockResolvedValue([{ id: 'existing-scenario-1' }]);
            mockTx.quoteScenario.update.mockResolvedValue({ id: 'existing-scenario-1' });
            mockTx.quoteItem.deleteMany.mockResolvedValue({ count: 0 });

            await ScenariosEngine.syncScenarios(mockTx, 'quote-1', 'store-1', scenarios);

            expect(mockTx.quoteScenario.update).toHaveBeenCalledWith({
                where: { id: 'existing-scenario-1', storeId: 'store-1' },
                data: expect.objectContaining({
                    name: 'Updated Scenario',
                    grossAmount: 2000,
                    netAmount: 1900,
                })
            });
        });

        it('should delete scenarios that are not in input', async () => {
            const scenarios: any[] = [];

            mockTx.quoteScenario.findMany.mockResolvedValue([
                { id: 'old-1' },
                { id: 'old-2' }
            ]);
            mockTx.quoteScenario.deleteMany.mockResolvedValue({ count: 2 });

            await ScenariosEngine.syncScenarios(mockTx, 'quote-1', 'store-1', scenarios);

            expect(mockTx.quoteScenario.deleteMany).toHaveBeenCalledWith({
                where: { id: { in: ['old-1', 'old-2'] }, storeId: 'store-1' }
            });
        });

        it('should not delete anything when no scenarios to remove', async () => {
            const scenarios = [
                {
                    id: 'existing-1',
                    name: 'Scenario',
                    isRecommended: true,
                    grossAmount: 1000,
                    discount: 0,
                    netAmount: 1000,
                    profit: 500,
                    margin: 50,
                    items: []
                }
            ];

            mockTx.quoteScenario.findMany.mockResolvedValue([{ id: 'existing-1' }]);
            mockTx.quoteScenario.update.mockResolvedValue({ id: 'existing-1' });
            mockTx.quoteItem.deleteMany.mockResolvedValue({ count: 0 });

            await ScenariosEngine.syncScenarios(mockTx, 'quote-1', 'store-1', scenarios);

            expect(mockTx.quoteScenario.deleteMany).not.toHaveBeenCalled();
        });

        it('should sync items for scenario', async () => {
            const scenarios = [
                {
                    name: 'Scenario with Items',
                    isRecommended: true,
                    grossAmount: 1500,
                    discount: 0,
                    netAmount: 1500,
                    profit: 700,
                    margin: 46,
                    items: [
                        {
                            type: 'PRODUCT',
                            productId: 'p-1',
                            description: 'Product 1',
                            quantity: 2,
                            price: 500,
                            costPrice: 250,
                            discount: 0
                        },
                        {
                            type: 'SERVICE',
                            description: 'Labor',
                            quantity: 1,
                            price: 500,
                            costPrice: 50,
                            discount: 0
                        }
                    ]
                }
            ];

            mockTx.quoteScenario.findMany.mockResolvedValue([]);
            mockTx.quoteScenario.create.mockResolvedValue({ id: 'new-scenario-1' });
            mockTx.quoteItem.deleteMany.mockResolvedValue({ count: 0 });
            mockTx.quoteItem.createMany.mockResolvedValue({ count: 2 });

            await ScenariosEngine.syncScenarios(mockTx, 'quote-1', 'store-1', scenarios);

            expect(mockTx.quoteItem.createMany).toHaveBeenCalledWith({
                data: expect.arrayContaining([
                    expect.objectContaining({
                        storeId: 'store-1',
                        scenarioId: 'new-scenario-1',
                        type: 'PRODUCT',
                        productId: 'p-1',
                        description: 'Product 1',
                        quantity: 2,
                        price: 500,
                    }),
                    expect.objectContaining({
                        type: 'SERVICE',
                        description: 'Labor',
                        quantity: 1,
                        price: 500,
                    })
                ])
            });
        });

        it('should handle empty items array', async () => {
            const scenarios = [
                {
                    name: 'Scenario No Items',
                    isRecommended: true,
                    grossAmount: 1000,
                    discount: 0,
                    netAmount: 1000,
                    profit: 500,
                    margin: 50,
                    items: []
                }
            ];

            mockTx.quoteScenario.findMany.mockResolvedValue([]);
            mockTx.quoteScenario.create.mockResolvedValue({ id: 'new-scenario-1' });
            mockTx.quoteItem.deleteMany.mockResolvedValue({ count: 0 });

            await ScenariosEngine.syncScenarios(mockTx, 'quote-1', 'store-1', scenarios);

            expect(mockTx.quoteItem.createMany).not.toHaveBeenCalled();
        });
    });
});

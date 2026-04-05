/**
 * Unit tests for PricingEngine
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { PricingEngine } from '../../../src/modules/quotes_engine/engines/pricing.engine.js';

describe('PricingEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('calculateScenario', () => {
        it('should calculate scenario with single item', () => {
            const productMap = new Map([
                ['p-1', { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50 }]
            ]);

            const scenario = {
                id: 's-1',
                name: 'Scenario 1',
                items: [
                    { productId: 'p-1', quantity: 1, price: 100 }
                ],
                discount: 0
            };

            const result = PricingEngine.calculateScenario(scenario, productMap);

            expect(result.grossAmount).toBe(100);
            expect(result.netAmount).toBe(100);
            expect(result.costAmount).toBe(50);
            expect(result.profit).toBe(50);
            expect(result.margin).toBe(50);
            expect(result.items).toHaveLength(1);
        });

        it('should calculate scenario with multiple items', () => {
            const productMap = new Map([
                ['p-1', { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50 }],
                ['p-2', { id: 'p-2', name: 'Product 2', salePrice: 200, costPrice: 100 }]
            ]);

            const scenario = {
                id: 's-1',
                name: 'Scenario 1',
                items: [
                    { productId: 'p-1', quantity: 2, price: 100 },
                    { productId: 'p-2', quantity: 1, price: 200 }
                ],
                discount: 0
            };

            const result = PricingEngine.calculateScenario(scenario, productMap);

            expect(result.grossAmount).toBe(400); // 2*100 + 1*200
            expect(result.netAmount).toBe(400);
            expect(result.costAmount).toBe(200); // 2*50 + 1*100
            expect(result.profit).toBe(200);
        });

        it('should apply item-level discount', () => {
            const productMap = new Map([
                ['p-1', { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50 }]
            ]);

            const scenario = {
                id: 's-1',
                name: 'Scenario 1',
                items: [
                    { productId: 'p-1', quantity: 2, price: 100, discount: 10 } // 10 per item
                ],
                discount: 0
            };

            const result = PricingEngine.calculateScenario(scenario, productMap);

            expect(result.items[0].netTotal).toBe(180); // (100-10) * 2
            expect(result.netAmount).toBe(180);
        });

        it('should apply scenario-level discount', () => {
            const productMap = new Map([
                ['p-1', { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50 }]
            ]);

            const scenario = {
                id: 's-1',
                name: 'Scenario 1',
                items: [
                    { productId: 'p-1', quantity: 1, price: 100 }
                ],
                discount: 20
            };

            const result = PricingEngine.calculateScenario(scenario, productMap);

            expect(result.netAmount).toBe(80); // 100 - 20
            expect(result.discount).toBe(20);
        });

        it('should handle custom items without productId', () => {
            const productMap = new Map();

            const scenario = {
                id: 's-1',
                name: 'Custom Service',
                items: [
                    { name: 'Custom Service', quantity: 1, price: 150, costPrice: 0 }
                ],
                discount: 0
            };

            const result = PricingEngine.calculateScenario(scenario, productMap);

            expect(result.grossAmount).toBe(150);
            expect(result.netAmount).toBe(150);
            expect(result.items[0].costPrice).toBe(0);
        });

        it('should not return negative net amount', () => {
            const productMap = new Map([
                ['p-1', { id: 'p-1', name: 'Product 1', salePrice: 50, costPrice: 30 }]
            ]);

            const scenario = {
                id: 's-1',
                name: 'Scenario 1',
                items: [
                    { productId: 'p-1', quantity: 1, price: 50 }
                ],
                discount: 100 // More than total
            };

            const result = PricingEngine.calculateScenario(scenario, productMap);

            expect(result.netAmount).toBe(0);
        });

        it('should calculate profit correctly', () => {
            const productMap = new Map([
                ['p-1', { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 60 }]
            ]);

            const scenario = {
                id: 's-1',
                name: 'Scenario 1',
                items: [
                    { productId: 'p-1', quantity: 1, price: 100 }
                ],
                discount: 0
            };

            const result = PricingEngine.calculateScenario(scenario, productMap);

            expect(result.profit).toBe(40); // 100 - 60
        });

        it('should calculate margin correctly', () => {
            const productMap = new Map([
                ['p-1', { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50 }]
            ]);

            const scenario = {
                id: 's-1',
                name: 'Scenario 1',
                items: [
                    { productId: 'p-1', quantity: 1, price: 100 }
                ],
                discount: 0
            };

            const result = PricingEngine.calculateScenario(scenario, productMap);

            expect(result.margin).toBe(50); // (100-50)/100 * 100 = 50%
        });

        it('should handle zero margin', () => {
            const productMap = new Map([
                ['p-1', { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 100 }]
            ]);

            const scenario = {
                id: 's-1',
                name: 'Scenario 1',
                items: [
                    { productId: 'p-1', quantity: 1, price: 100 }
                ],
                discount: 0
            };

            const result = PricingEngine.calculateScenario(scenario, productMap);

            expect(result.margin).toBe(0);
            expect(result.profit).toBe(0);
        });

        it('should use product salePrice when item price is 0', () => {
            const productMap = new Map([
                ['p-1', { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50 }]
            ]);

            const scenario = {
                id: 's-1',
                name: 'Scenario 1',
                items: [
                    { productId: 'p-1', quantity: 1, price: 0 } // Price 0, should use product salePrice
                ],
                discount: 0
            };

            const result = PricingEngine.calculateScenario(scenario, productMap);

            expect(result.items[0].price).toBe(100);
            expect(result.grossAmount).toBe(100);
        });

        it('should mark isRecommended correctly', () => {
            const productMap = new Map();

            const scenarioRecommended = {
                id: 's-1',
                name: 'Recommended',
                isRecommended: true,
                items: [{ name: 'Item', quantity: 1, price: 100 }],
                discount: 0
            };

            const scenarioNotRecommended = {
                id: 's-2',
                name: 'Not Recommended',
                items: [{ name: 'Item', quantity: 1, price: 100 }],
                discount: 0
            };

            const resultRecommended = PricingEngine.calculateScenario(scenarioRecommended, productMap);
            const resultNotRecommended = PricingEngine.calculateScenario(scenarioNotRecommended, productMap);

            expect(resultRecommended.isRecommended).toBe(true);
            expect(resultNotRecommended.isRecommended).toBe(false);
        });
    });

    describe('calculateAll', () => {
        it('should calculate all scenarios', () => {
            const productMap = new Map([
                ['p-1', { id: 'p-1', name: 'Product 1', salePrice: 100, costPrice: 50 }]
            ]);

            const scenarios = [
                {
                    id: 's-1',
                    name: 'Scenario 1',
                    items: [{ productId: 'p-1', quantity: 1, price: 100 }],
                    discount: 0
                },
                {
                    id: 's-2',
                    name: 'Scenario 2',
                    items: [{ productId: 'p-1', quantity: 2, price: 100 }],
                    discount: 0
                }
            ];

            const result = PricingEngine.calculateAll(scenarios, productMap);

            expect(result).toHaveLength(2);
            expect(result[0].grossAmount).toBe(100);
            expect(result[1].grossAmount).toBe(200);
        });

        it('should return empty array when no scenarios', () => {
            const productMap = new Map();

            const result = PricingEngine.calculateAll([], productMap);

            expect(result).toHaveLength(0);
        });
    });
});

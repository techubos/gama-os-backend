/**
 * Unit tests for FinancialEngineV2
 */
import { describe, it, expect } from 'vitest';
import { FinancialEngineV2 } from '../../../src/modules/pdv_v2/engine/financial.engine.js';
import { PdvItemV2, PdvPaymentV2 } from '../../../src/modules/pdv_v2/pdv.types.js';

describe('FinancialEngineV2', () => {
    describe('calculate', () => {
        it('should calculate simple sale correctly', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 2, unitPrice: 5000, name: 'Produto 1', discount: 0 }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments: [],
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: { 'p1': 3000 }
            });

            expect(result.subtotal).toBe(10000);
            expect(result.total).toBe(10000);
            expect(result.totalQty).toBe(2);
            expect(result.profit).toBe(4000); // 10000 - 6000
        });

        it('should apply item discount correctly', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 10000, name: 'Produto', discount: 10 }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments: [],
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: { 'p1': 5000 }
            });

            expect(result.subtotal).toBe(10000);
            expect(result.discountValue).toBe(0); // Item discount is in itemsDetailed, not discountValue
            expect(result.total).toBe(9000);
        });

        it('should apply global discount correctly', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 10000, name: 'Produto', discount: 0 }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments: [],
                globalDiscountPct: 10,
                tradeInValue: 0,
                productCosts: { 'p1': 5000 }
            });

            expect(result.subtotal).toBe(10000);
            expect(result.discountValue).toBe(1000); // 10% of 10000
            expect(result.total).toBe(9000);
        });

        it('should calculate with both item and global discount', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 10000, name: 'Produto', discount: 10 }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments: [],
                globalDiscountPct: 10,
                tradeInValue: 0,
                productCosts: { 'p1': 5000 }
            });

            // Item subtotal: 10000
            // Item discount: 10% = 1000
            // After item discount: 9000
            // Global discount: 10% of 9000 = 900
            // Total: 8100
            expect(result.total).toBe(8100);
        });

        it('should apply trade-in value correctly', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 10000, name: 'Produto', discount: 0 }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments: [],
                globalDiscountPct: 0,
                tradeInValue: 2000,
                productCosts: { 'p1': 5000 }
            });

            expect(result.total).toBe(8000);
        });

        it('should calculate change correctly', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 9000, name: 'Produto', discount: 0 }
            ];
            const payments: PdvPaymentV2[] = [
                { method: 'CASH', amount: 10000, installments: 1, passFee: false }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments,
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: { 'p1': 5000 }
            });

            expect(result.paymentsTotal).toBe(10000);
            expect(result.change).toBe(1000);
        });

        it('should not give negative change', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 10000, name: 'Produto', discount: 0 }
            ];
            const payments: PdvPaymentV2[] = [
                { method: 'CASH', amount: 5000, installments: 1, passFee: false }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments,
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: { 'p1': 5000 }
            });

            expect(result.change).toBe(0);
        });

        it('should calculate debit card fee correctly', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 10000, name: 'Produto', discount: 0 }
            ];
            const payments: PdvPaymentV2[] = [
                { method: 'DEBIT_CARD', amount: 10000, installments: 1, passFee: false }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments,
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: { 'p1': 5000 }
            });

            expect(result.totalFees).toBe(190); // 1.9% of 10000
            // Net after fees: 10000 - 190 = 9810
            expect(result.profit).toBe(4810); // 9810 - 5000
        });

        it('should calculate credit card fee correctly', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 10000, name: 'Produto', discount: 0 }
            ];
            const payments: PdvPaymentV2[] = [
                { method: 'CREDIT_CARD', amount: 10000, installments: 1, passFee: false }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments,
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: { 'p1': 5000 }
            });

            expect(result.totalFees).toBe(350); // 3.5% of 10000
            // Net after fees: 10000 - 350 = 9650
            expect(result.profit).toBe(4650); // 9650 - 5000
        });

        it('should calculate profit correctly after fees', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 10000, name: 'Produto', discount: 0 }
            ];
            const payments: PdvPaymentV2[] = [
                { method: 'DEBIT_CARD', amount: 10000, installments: 1, passFee: false }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments,
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: { 'p1': 5000 }
            });

            // Net: 10000 - 190 = 9810
            // Cost: 5000
            // Profit: 9810 - 5000 = 4810
            expect(result.profit).toBe(4810);
        });

        it('should calculate margin correctly', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 10000, name: 'Produto', discount: 0 }
            ];
            const payments: PdvPaymentV2[] = [
                { method: 'DEBIT_CARD', amount: 10000, installments: 1, passFee: false }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments,
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: { 'p1': 5000 }
            });

            // Total after fees: 10000 - 190 = 9810 (this is used as "net" in profit calc)
            // Profit: 9810 - 5000 = 4810
            // Margin: 4810 / 9810 * 100 ≈ 49.03%
            expect(result.margin).toBeCloseTo(49.03, 1);
        });

        it('should handle zero total correctly', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 1, unitPrice: 5000, name: 'Produto', discount: 0 }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments: [],
                globalDiscountPct: 0,
                tradeInValue: 10000, // Trade-in exceeds total
                productCosts: { 'p1': 3000 }
            });

            expect(result.total).toBe(0);
        });

        it('should handle multiple items', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 2, unitPrice: 5000, name: 'Produto 1', discount: 0 },
                { productId: 'p2', quantity: 3, unitPrice: 3000, name: 'Produto 2', discount: 0 }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments: [],
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: { 'p1': 3000, 'p2': 2000 }
            });

            expect(result.subtotal).toBe(19000); // 2*5000 + 3*3000
            expect(result.totalQty).toBe(5);
            expect(result.total).toBe(19000);
        });

        it('should handle custom items without product cost', () => {
            const items: PdvItemV2[] = [
                { productId: 'custom-1', quantity: 1, unitPrice: 5000, name: 'Custom Item', discount: 0 }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments: [],
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: {}
            });

            expect(result.subtotal).toBe(5000);
            expect(result.total).toBe(5000);
            expect(result.profit).toBe(5000); // No cost for custom items
        });

        it('should include itemsDetailed in result', () => {
            const items: PdvItemV2[] = [
                { productId: 'p1', quantity: 2, unitPrice: 5000, name: 'Produto', discount: 10 }
            ];

            const result = FinancialEngineV2.calculate({
                items,
                payments: [],
                globalDiscountPct: 0,
                tradeInValue: 0,
                productCosts: { 'p1': 3000 }
            });

            expect(result.itemsDetailed).toHaveLength(1);
            expect(result.itemsDetailed[0].subtotal).toBe(10000);
            expect(result.itemsDetailed[0].total).toBe(9000); // After 10% discount
        });
    });
});

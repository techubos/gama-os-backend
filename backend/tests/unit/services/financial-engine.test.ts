/**
 * Unit tests for FinancialEngine
 */
import { describe, it, expect } from 'vitest';
import { FinancialEngine } from '../../../src/services/financial-engine.js';

describe('FinancialEngine', () => {
    describe('calculateProductMetrics', () => {
        it('should calculate metrics correctly', () => {
            const result = FinancialEngine.calculateProductMetrics(100, 60);

            expect(result.profit).toBe(40);
            expect(result.margin).toBe(40);
            expect(result.markup).toBeCloseTo(66.67, 1);
        });

        it('should return zero for zero sale price', () => {
            const result = FinancialEngine.calculateProductMetrics(0, 60);

            expect(result.profit).toBe(-60);
            expect(result.margin).toBe(0);
            expect(result.markup).toBe(-100);
        });

        it('should handle negative values', () => {
            const result = FinancialEngine.calculateProductMetrics(-100, 60);

            expect(result.profit).toBe(-60);
            expect(result.margin).toBe(0);
        });
    });

    describe('calculateDiscount', () => {
        it('should calculate percentage discount correctly', () => {
            expect(FinancialEngine.calculateDiscount(100, 10)).toBe(10);
            expect(FinancialEngine.calculateDiscount(1000, 5)).toBe(50);
        });

        it('should return 0 for 0% discount', () => {
            expect(FinancialEngine.calculateDiscount(100, 0)).toBe(0);
        });

        it('should return 0 for negative discount', () => {
            expect(FinancialEngine.calculateDiscount(100, -10)).toBe(0);
        });

        it('should return full amount for 100% discount', () => {
            expect(FinancialEngine.calculateDiscount(100, 100)).toBe(100);
        });
    });

    describe('calculateInstallments', () => {
        it('should return single installment for count 1', () => {
            expect(FinancialEngine.calculateInstallments(100, 1)).toEqual([100]);
        });

        it('should divide evenly when divisible', () => {
            expect(FinancialEngine.calculateInstallments(100, 2)).toEqual([50, 50]);
            expect(FinancialEngine.calculateInstallments(300, 3)).toEqual([100, 100, 100]);
        });

        it('should adjust last installment for remainder', () => {
            const result = FinancialEngine.calculateInstallments(100, 3);
            expect(result[0]).toBe(33);
            expect(result[1]).toBe(33);
            expect(result[2]).toBe(34);
        });
    });

    describe('calculateCardFee', () => {
        it('should calculate fee correctly when passFee is false', () => {
            const result = FinancialEngine.calculateCardFee({
                amount: 100,
                feePercentage: 3,
                fixedFee: 1,
                passFee: false
            });

            expect(result.grossAmount).toBe(100);
            expect(result.feeAmount).toBe(4);
            expect(result.netAmount).toBe(96);
        });

        it('should increase gross when passFee is true', () => {
            const result = FinancialEngine.calculateCardFee({
                amount: 100,
                feePercentage: 3,
                fixedFee: 1,
                passFee: true
            });

            expect(result.grossAmount).toBeGreaterThan(100);
            expect(result.netAmount).toBe(100);
        });

        it('should handle zero fee', () => {
            const result = FinancialEngine.calculateCardFee({
                amount: 100,
                feePercentage: 0,
                fixedFee: 0,
                passFee: false
            });

            expect(result.grossAmount).toBe(100);
            expect(result.feeAmount).toBe(0);
            expect(result.netAmount).toBe(100);
        });

        it('should handle 100% fee with passFee true (division by zero protection)', () => {
            const result = FinancialEngine.calculateCardFee({
                amount: 100,
                feePercentage: 100,
                fixedFee: 0,
                passFee: true
            });

            expect(result.grossAmount).toBe(100);
            expect(result.feeAmount).toBe(0);
            expect(result.netAmount).toBe(100);
        });

        it('should handle NaN inputs in product metrics', () => {
            const result = FinancialEngine.calculateProductMetrics(NaN, 60);
            expect(result.profit).toBe(0);
            expect(result.margin).toBe(0);
            expect(result.markup).toBe(0);
        });
    });
});

/**
 * Unit tests for ServiceOrderCalculationService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockSequenceService = vi.hoisted(() => ({
    getNextNumber: vi.fn(),
}));

vi.mock('../../../src/services/sequence.service.js', () => ({
    SequenceService: mockSequenceService,
}));

import { ServiceOrderCalculationService } from '../../../src/modules/service-orders/service-order-calculation.service.js';

describe('ServiceOrderCalculationService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getNextNumber', () => {
        it('should call SequenceService with correct parameters', async () => {
            mockSequenceService.getNextNumber.mockResolvedValue(123);

            const result = await ServiceOrderCalculationService.getNextNumber({}, 'store-1');

            expect(result).toBe(123);
            expect(mockSequenceService.getNextNumber).toHaveBeenCalledWith({}, 'store-1', 'OS');
        });
    });

    describe('calculatePayment', () => {
        it('should calculate CASH payment with no fees', async () => {
            const result = await ServiceOrderCalculationService.calculatePayment('store-1', {
                method: 'CASH',
                amount: 10000,
                isRepasse: false,
            });

            expect(result.grossAmount).toBe(10000);
            expect(result.fees).toBe(0);
            expect(result.netAmount).toBe(10000);
            expect(result.finalAmount).toBe(10000);
            expect(result.repasse).toBe(0);
        });

        it('should calculate PIX payment with 0.99% fee', async () => {
            const result = await ServiceOrderCalculationService.calculatePayment('store-1', {
                method: 'PIX',
                amount: 10000,
                isRepasse: false,
            });

            expect(result.grossAmount).toBe(10000);
            expect(result.fees).toBe(99); // 10000 * 0.0099 = 99
            expect(result.netAmount).toBe(9901);
            expect(result.finalAmount).toBe(10000);
        });

        it('should calculate DEBIT_CARD payment with 1.49% fee', async () => {
            const result = await ServiceOrderCalculationService.calculatePayment('store-1', {
                method: 'DEBIT_CARD',
                amount: 10000,
                isRepasse: false,
            });

            expect(result.fees).toBe(149); // 10000 * 0.0149 = 149
            expect(result.netAmount).toBe(9851);
        });

        it('should calculate CREDIT_CARD payment with 2.89% fee', async () => {
            const result = await ServiceOrderCalculationService.calculatePayment('store-1', {
                method: 'CREDIT_CARD',
                amount: 10000,
                isRepasse: false,
            });

            expect(result.fees).toBe(289); // 10000 * 0.0289 = 289
            expect(result.netAmount).toBe(9711);
        });

        it('should calculate INSTALLMENT payment with 4.99% fee', async () => {
            const result = await ServiceOrderCalculationService.calculatePayment('store-1', {
                method: 'INSTALLMENT',
                amount: 10000,
                isRepasse: false,
            });

            expect(result.fees).toBe(499); // 10000 * 0.0499 = 499
            expect(result.netAmount).toBe(9501);
        });

        it('should calculate OTHER payment with no fees', async () => {
            const result = await ServiceOrderCalculationService.calculatePayment('store-1', {
                method: 'OTHER',
                amount: 10000,
                isRepasse: false,
            });

            expect(result.fees).toBe(0);
            expect(result.netAmount).toBe(10000);
        });

        it('should apply repasse logic - amount + fees, net = amount', async () => {
            const result = await ServiceOrderCalculationService.calculatePayment('store-1', {
                method: 'CREDIT_CARD',
                amount: 10000,
                isRepasse: true,
            });

            expect(result.grossAmount).toBe(10000);
            expect(result.fees).toBe(289);
            expect(result.finalAmount).toBe(10289); // amount + fees
            expect(result.netAmount).toBe(10000); // original amount
            expect(result.repasse).toBe(289);
        });
    });

    describe('calculate', () => {
        it('should calculate with service items', async () => {
            const result = await ServiceOrderCalculationService.calculate('store-1', 'user-1', {
                serviceItems: [
                    { name: 'Screen repair', price: 500, costPrice: 200, quantity: 1 },
                    { name: 'Battery', price: 200, costPrice: 80, quantity: 2 },
                ],
                laborCost: 100,
                partsCost: 50,
                additionalCost: 25,
                discount: 50,
            });

            expect(result.grossAmount).toBe(1075); // (500*1) + (200*2) + 100 + 50 + 25
            expect(result.totalCost).toBe(410); // (200*1) + (80*2) + 50 (partsCost)
            expect(result.discount).toBe(50);
            expect(result.totalAmount).toBe(1025); // 1075 - 50
            expect(result.profit).toBe(615); // 1025 - 410
            expect(result.margin).toBe(60); // (615 / 1025) * 100 = ~60
            expect(result.items).toHaveLength(2);
        });

        it('should calculate with only labor and parts costs', async () => {
            const result = await ServiceOrderCalculationService.calculate('store-1', 'user-1', {
                serviceItems: [],
                laborCost: 200,
                partsCost: 100,
                additionalCost: 50,
                discount: 25,
            });

            expect(result.grossAmount).toBe(350); // 200 + 100 + 50
            expect(result.totalCost).toBe(100); // only parts cost
            expect(result.totalAmount).toBe(325); // 350 - 25
            expect(result.profit).toBe(225); // 325 - 100
        });

        it('should handle zero discount', async () => {
            const result = await ServiceOrderCalculationService.calculate('store-1', 'user-1', {
                serviceItems: [{ name: 'Repair', price: 1000, costPrice: 400 }],
                discount: 0,
            });

            expect(result.totalAmount).toBe(1000);
            expect(result.profit).toBe(600);
        });

        it('should not return negative total amount', async () => {
            const result = await ServiceOrderCalculationService.calculate('store-1', 'user-1', {
                serviceItems: [],
                laborCost: 0,
                partsCost: 0,
                additionalCost: 0,
                discount: 100,
            });

            expect(result.totalAmount).toBe(0);
        });

        it('should calculate margin correctly', async () => {
            const result = await ServiceOrderCalculationService.calculate('store-1', 'user-1', {
                serviceItems: [{ name: 'Repair', price: 1000, costPrice: 500 }],
                discount: 0,
            });

            expect(result.margin).toBe(50); // profit 500 / total 1000 * 100 = 50
        });

        it('should calculate markup correctly', async () => {
            const result = await ServiceOrderCalculationService.calculate('store-1', 'user-1', {
                serviceItems: [{ name: 'Repair', price: 1000, costPrice: 500 }],
                discount: 0,
            });

            expect(result.markup).toBe(100); // profit 500 / cost 500 * 100 = 100
        });

        it('should handle zero values', async () => {
            const result = await ServiceOrderCalculationService.calculate('store-1', 'user-1', {
                serviceItems: [],
                laborCost: 0,
                partsCost: 0,
                additionalCost: 0,
                discount: 0,
            });

            expect(result.grossAmount).toBe(0);
            expect(result.totalCost).toBe(0);
            expect(result.totalAmount).toBe(0);
            expect(result.profit).toBe(0);
        });

        it('should process items with quantity', async () => {
            const result = await ServiceOrderCalculationService.calculate('store-1', 'user-1', {
                serviceItems: [{ name: 'Parts', price: 100, costPrice: 50, quantity: 3 }],
                discount: 0,
            });

            expect(result.items[0].subtotal).toBe(300);
            expect(result.items[0].total).toBe(300);
            expect(result.grossAmount).toBe(300);
            expect(result.totalCost).toBe(150);
        });
    });
});

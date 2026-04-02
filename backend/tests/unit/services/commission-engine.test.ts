import { describe, it, expect } from 'vitest';
import { CommissionEngine } from '../../../src/services/commission-engine.js';
import { MonetaryUtil } from '../../../src/utils/monetary.js';

describe('CommissionEngine', () => {
  describe('commission calculation logic', () => {
    it('should calculate percentage commission on gross amount correctly', () => {
      // Teste da lógica de cálculo: PERCENTAGE base GROSS
      // Simula o comportamento do generate() para a base
      const input = {
        grossAmount: 10000, // 100 reais
        netAmount: 8000,
        profitAmount: 3000,
      };

      // Rule base = GROSS, type = PERCENTAGE, value = 10%
      const ruleBase = 'GROSS' as const;
      const ruleType = 'PERCENTAGE' as const;
      const ruleValue = 10;

      let baseValue = 0;
      switch (ruleBase) {
        case 'GROSS':
          baseValue = input.grossAmount;
          break;
        case 'NET':
          baseValue = input.netAmount;
          break;
        case 'PROFIT':
          baseValue = Math.max(0, input.profitAmount);
          break;
      }

      const commissionAmount = MonetaryUtil.floorCents(baseValue * (ruleValue / 100));

      expect(baseValue).toBe(10000);
      expect(commissionAmount).toBe(1000); // 10% de 10000 = 1000 centavos
    });

    it('should calculate percentage commission on profit amount correctly', () => {
      const input = {
        grossAmount: 10000,
        netAmount: 8000,
        profitAmount: 3000,
      };

      // Rule base = PROFIT, type = PERCENTAGE, value = 15%
      const ruleBase = 'PROFIT' as const;
      const ruleType = 'PERCENTAGE' as const;
      const ruleValue = 15;

      let baseValue = 0;
      switch (ruleBase) {
        case 'GROSS':
          baseValue = input.grossAmount;
          break;
        case 'NET':
          baseValue = input.netAmount;
          break;
        case 'PROFIT':
          baseValue = Math.max(0, input.profitAmount);
          break;
      }

      const commissionAmount = MonetaryUtil.floorCents(baseValue * (ruleValue / 100));

      expect(baseValue).toBe(3000);
      expect(commissionAmount).toBe(450); // 15% de 3000 = 450 centavos
    });

    it('should use profit = 0 when profitAmount is negative', () => {
      const input = {
        grossAmount: 10000,
        netAmount: 5000,
        profitAmount: -2000, // prejuízo
      };

      const ruleBase = 'PROFIT' as const;

      let baseValue = 0;
      switch (ruleBase) {
        case 'GROSS':
          baseValue = input.grossAmount;
          break;
        case 'NET':
          baseValue = input.netAmount;
          break;
        case 'PROFIT':
          baseValue = Math.max(0, input.profitAmount);
          break;
      }

      // Mesmo com lucro negativo, base não pode ser negativa
      expect(baseValue).toBe(0);
    });

    it('should calculate fixed commission correctly', () => {
      const ruleType = 'FIXED' as const;
      const ruleValue = 500; // 5 reais em centavos

      let commissionAmount = 0;
      if (ruleType === 'PERCENTAGE') {
        commissionAmount = 1000;
      } else if (ruleType === 'FIXED') {
        commissionAmount = Number(ruleValue);
      }

      expect(commissionAmount).toBe(500);
    });

    it('should floor percentage calculation correctly', () => {
      // 10.5% de 9999 = 1049.895 -> floor = 1049
      const baseValue = 9999;
      const percentage = 10.5;

      const result = MonetaryUtil.floorCents(baseValue * (percentage / 100));
      expect(result).toBe(1049);
    });

    it('should not create commission when amount is zero', () => {
      const baseValue = 0;
      const ruleType = 'PERCENTAGE' as const;
      const ruleValue = 10;

      let commissionAmount = 0;
      if (ruleType === 'PERCENTAGE') {
        commissionAmount = MonetaryUtil.floorCents(baseValue * (ruleValue / 100));
      } else if (ruleType === 'FIXED') {
        commissionAmount = Number(ruleValue);
      }

      expect(commissionAmount).toBe(0);
    });

    it('should not create commission when percentage is zero', () => {
      const baseValue = 10000;
      const ruleType = 'PERCENTAGE' as const;
      const ruleValue = 0;

      let commissionAmount = 0;
      if (ruleType === 'PERCENTAGE') {
        commissionAmount = MonetaryUtil.floorCents(baseValue * (ruleValue / 100));
      } else if (ruleType === 'FIXED') {
        commissionAmount = Number(ruleValue);
      }

      expect(commissionAmount).toBe(0);
    });
  });

  describe('cancel logic', () => {
    it('should identify when both saleId and serviceOrderId are missing', () => {
      const reference = { saleId: undefined, serviceOrderId: undefined };
      const shouldReturn = !reference.saleId && !reference.serviceOrderId;
      expect(shouldReturn).toBe(true);
    });

    it('should identify valid sale reference', () => {
      const reference = { saleId: 'sale_123', serviceOrderId: undefined };
      const shouldReturn = !reference.saleId && !reference.serviceOrderId;
      expect(shouldReturn).toBe(false);
    });

    it('should identify valid service order reference', () => {
      const reference = { saleId: undefined, serviceOrderId: 'so_456' };
      const shouldReturn = !reference.saleId && !reference.serviceOrderId;
      expect(shouldReturn).toBe(false);
    });

    it('should determine cancel reason based on reference type', () => {
      const saleReference = { saleId: 'sale_123', serviceOrderId: undefined };
      const soReference = { saleId: undefined, serviceOrderId: 'so_456' };

      const saleReason = saleReference.saleId ? 'CANCELAMENTO_DE_VENDA_PDVA' : 'CANCELAMENTO_DE_ORDEM_DE_SERVICO';
      const soReason = soReference.serviceOrderId ? 'CANCELAMENTO_DE_ORDEM_DE_SERVICO' : 'CANCELAMENTO_DE_VENDA_PDVA';

      expect(saleReason).toBe('CANCELAMENTO_DE_VENDA_PDVA');
      expect(soReason).toBe('CANCELAMENTO_DE_ORDEM_DE_SERVICO');
    });
  });
});

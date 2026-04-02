import { describe, it, expect } from 'vitest';
import { z } from 'zod';
// Import schemas directly for testing
import {
  createBankAccountSchema,
  createCostCenterSchema,
  createTransactionCategorySchema,
  createFinancialTransactionSchema,
  updateFinancialTransactionSchema,
} from '../../../src/modules/finances/finance.schemas.js';

describe('Finance Schemas', () => {
  describe('createBankAccountSchema', () => {
    it('should validate correct bank account data', () => {
      const validData = {
        name: 'Conta Bradesco',
        type: 'BANK' as const,
      };

      const result = createBankAccountSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject empty name', () => {
      const invalidData = {
        name: '',
        type: 'BANK' as const,
      };

      const result = createBankAccountSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject invalid account type', () => {
      const invalidData = {
        name: 'Conta',
        type: 'INVALID' as any,
      };

      const result = createBankAccountSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
    });
  });

  describe('createCostCenterSchema', () => {
    it('should validate correct cost center data', () => {
      const validData = {
        name: 'Aluguel',
        type: 'EXPENSE' as const,
        isActive: true,
      };

      const result = createCostCenterSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject empty name', () => {
      const invalidData = {
        name: '',
        type: 'EXPENSE' as const,
      };

      const result = createCostCenterSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
    });
  });

  describe('createFinancialTransactionSchema', () => {
    it('should validate correct transaction data', () => {
      const validData = {
        accountId: 'acc_123',
        categoryId: 'cat_123',
        type: 'IN' as const,
        status: 'PENDING' as const,
        description: 'Recebimento de OS',
        amount: 10000, // em centavos
        dueDate: '2026-04-01T00:00:00.000Z',
      };

      const result = createFinancialTransactionSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject negative amount', () => {
      const invalidData = {
        accountId: 'acc_123',
        type: 'IN' as const,
        status: 'PENDING' as const,
        description: 'Test',
        amount: -100, // negativo não permitido
        dueDate: '2026-04-01T00:00:00.000Z',
      };

      const result = createFinancialTransactionSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject invalid transaction type', () => {
      const invalidData = {
        type: 'INVALID' as any,
        description: 'Test',
        amount: 100,
        dueDate: '2026-04-01T00:00:00.000Z',
      };

      const result = createFinancialTransactionSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should accept null for optional fields', () => {
      const validData = {
        accountId: null,
        categoryId: null,
        type: 'IN' as const,
        status: 'PENDING' as const,
        description: 'Recebimento',
        amount: 5000,
        dueDate: '2026-04-01T00:00:00.000Z',
      };

      const result = createFinancialTransactionSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });

  describe('updateFinancialTransactionSchema', () => {
    it('should validate partial update', () => {
      const validData = {
        description: 'Descrição atualizada',
        status: 'PAID' as const,
      };

      const result = updateFinancialTransactionSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should validate empty object (no updates)', () => {
      const validData = {};

      const result = updateFinancialTransactionSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });
});

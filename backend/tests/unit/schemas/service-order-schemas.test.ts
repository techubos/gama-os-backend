import { describe, it, expect } from 'vitest';
import {
  createServiceOrderSchema,
  updateServiceOrderSchema,
  updateStatusSchema,
  createPaymentSchema,
  listServiceOrdersSchema,
} from '../../../src/modules/service-orders/service-order.schemas.js';

describe('Service Order Schemas', () => {
  describe('createServiceOrderSchema', () => {
    it('should validate correct OS data', () => {
      const validData = {
        clientId: 'cli_123',
        priority: 'NORMAL' as const,
        deviceBrand: 'Apple',
        deviceModel: 'iPhone 14',
        reportedIssue: 'Tela quebrada',
        laborCost: 0,
        partsCost: 0,
        discount: 0,
        additionalCost: 0,
      };

      const result = createServiceOrderSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject missing clientId', () => {
      const invalidData = {
        priority: 'NORMAL' as const,
        deviceBrand: 'Apple',
        deviceModel: 'iPhone 14',
      };

      const result = createServiceOrderSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should reject negative costs', () => {
      const invalidData = {
        clientId: 'cli_123',
        laborCost: -100, // negativo
        partsCost: 0,
        discount: 0,
        additionalCost: 0,
      };

      const result = createServiceOrderSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should accept discount without validation against total', () => {
      // Schema não valida discount <= total, apenas verifica que é >= 0
      const validData = {
        clientId: 'cli_123',
        laborCost: 5000,
        partsCost: 0,
        discount: 6000, // maior que laborCost - schema aceita
        additionalCost: 0,
      };

      const result = createServiceOrderSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should accept valid priority values', () => {
      const priorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;

      for (const priority of priorities) {
        const validData = {
          clientId: 'cli_123',
          priority,
          laborCost: 0,
          partsCost: 0,
          discount: 0,
          additionalCost: 0,
        };

        const result = createServiceOrderSchema.safeParse(validData);
        expect(result.success).toBe(true);
      }
    });
  });

  describe('updateStatusSchema', () => {
    it('should validate correct status update', () => {
      const validData = {
        status: 'IN_REPAIR' as const,
        notes: 'Técnico começou o serviço',
      };

      const result = updateStatusSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should validate status without notes', () => {
      const validData = {
        status: 'WAITING_PICKUP' as const,
      };

      const result = updateStatusSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject invalid status', () => {
      const invalidData = {
        status: 'INVALID_STATUS' as any,
      };

      const result = updateStatusSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
    });
  });

  describe('createPaymentSchema', () => {
    it('should validate correct payment data', () => {
      const validData = {
        amount: 15000, // em centavos
        method: 'CREDIT_CARD' as const,
        installments: 3,
        idempotencyKey: 'unique_key_123',
      };

      const result = createPaymentSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should reject negative amount', () => {
      const invalidData = {
        amount: -500,
        method: 'PIX' as const,
      };

      const result = createPaymentSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should accept cash payment with installments', () => {
      // Schema não valida combinação method + installments
      const validData = {
        amount: 10000,
        method: 'CASH' as const,
        installments: 3,
      };

      const result = createPaymentSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should accept PIX without installments', () => {
      const validData = {
        amount: 10000,
        method: 'PIX' as const,
      };

      const result = createPaymentSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });

  describe('listServiceOrdersSchema', () => {
    it('should validate list with pagination', () => {
      const validData = {
        page: 1,
        limit: 20,
      };

      const result = listServiceOrdersSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });

    it('should apply default pagination', () => {
      const emptyData = {};

      const result = listServiceOrdersSchema.safeParse(emptyData);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.page).toBe(1);
        expect(result.data.limit).toBe(20);
      }
    });

    it('should reject limit over 100', () => {
      const invalidData = {
        limit: 200, // max é 100
      };

      const result = listServiceOrdersSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
    });

    it('should accept valid status filter', () => {
      const validData = {
        status: 'OPEN,IN_REPAIR',
      };

      const result = listServiceOrdersSchema.safeParse(validData);
      expect(result.success).toBe(true);
    });
  });
});

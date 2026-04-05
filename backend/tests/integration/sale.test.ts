/**
 * TESTES INTEGRAIS REAIS DE SALES - SEM MOCKS
 * Estes testes usam banco REAL, queries REAL, TODO REAL
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { testPrisma, cleanDatabase, createTestStore, randomEmail } from './setup';
import { Decimal } from '@prisma/client/runtime/library';

// Sale enums
const SaleType = {
  PDV: 'PDV',
  DEVICE: 'DEVICE',
  MIXED: 'MIXED'
} as const;

const SaleStatus = {
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  REFUNDED: 'REFUNDED'
} as const;

const PaymentMethod = {
  CASH: 'CASH',
  PIX: 'PIX',
  CREDIT_CARD: 'CREDIT_CARD',
  DEBIT_CARD: 'DEBIT_CARD',
  BANK_TRANSFER: 'BANK_TRANSFER',
  INSTALLMENT: 'INSTALLMENT',
  VOUCHER: 'VOUCHER',
  INTERNAL_CREDIT: 'INTERNAL_CREDIT',
  OTHER: 'OTHER'
} as const;

describe('💰 SALE - TESTES INTEGRAIS REAIS (SEM MOCKS)', () => {

  beforeAll(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  describe('🔴 CRITICAL - Criação de Sale', () => {
    it('should create sale with all fields', async () => {
      const store = await createTestStore();
      const email = randomEmail();
      const passwordHash = 'test-hash';

      const seller = await testPrisma.user.create({
        data: {
          email,
          name: 'Vendedor Teste',
          passwordHash,
          role: 'SELLER',
          storeId: store.id,
          isActive: true,
          baseSalary: 2000000
        }
      });

      const sale = await testPrisma.sale.create({
        data: {
          storeId: store.id,
          number: 1,
          sellerId: seller.id,
          type: SaleType.PDV,
          items: [
            { productId: 'prod1', name: 'Produto 1', quantity: 2, unitPrice: 1000, total: 2000 },
            { productId: 'prod2', name: 'Produto 2', quantity: 1, unitPrice: 500, total: 500 }
          ],
          grossAmount: 2500,
          discount: 0,
          netAmount: 2500,
          costAmount: 1000,
          status: SaleStatus.COMPLETED,
          notes: 'Venda normal'
        }
      });

      expect(sale.id).toBeDefined();
      expect(sale.storeId).toBe(store.id);
      expect(sale.number).toBe(1);
      expect(sale.netAmount).toBe(2500);
      expect(sale.status).toBe(SaleStatus.COMPLETED);
    });

    it('should generate unique sale number per store', async () => {
      const store = await createTestStore();
      const email = randomEmail();
      const passwordHash = 'test-hash';

      const seller = await testPrisma.user.create({
        data: {
          email,
          name: 'Vendedor Teste',
          passwordHash,
          role: 'SELLER',
          storeId: store.id,
          isActive: true
        }
      });

      const sale1 = await testPrisma.sale.create({
        data: {
          storeId: store.id,
          number: 1,
          sellerId: seller.id,
          type: SaleType.PDV,
          items: [],
          grossAmount: 1000,
          discount: 0,
          netAmount: 1000,
          costAmount: 500,
          status: SaleStatus.COMPLETED
        }
      });

      const sale2 = await testPrisma.sale.create({
        data: {
          storeId: store.id,
          number: 2,
          sellerId: seller.id,
          type: SaleType.PDV,
          items: [],
          grossAmount: 2000,
          discount: 0,
          netAmount: 2000,
          costAmount: 1000,
          status: SaleStatus.COMPLETED
        }
      });

      expect(sale1.number).toBe(1);
      expect(sale2.number).toBe(2);
    });

    it('should reject duplicate sale number in same store', async () => {
      const store = await createTestStore();
      const email = randomEmail();
      const passwordHash = 'test-hash';

      const seller = await testPrisma.user.create({
        data: {
          email,
          name: 'Vendedor Teste',
          passwordHash,
          role: 'SELLER',
          storeId: store.id,
          isActive: true
        }
      });

      await testPrisma.sale.create({
        data: {
          storeId: store.id,
          number: 100,
          sellerId: seller.id,
          type: SaleType.PDV,
          items: [],
          grossAmount: 1000,
          discount: 0,
          netAmount: 1000,
          costAmount: 500,
          status: SaleStatus.COMPLETED
        }
      });

      await expect(
        testPrisma.sale.create({
          data: {
            storeId: store.id,
            number: 100, // MESMO NÚMERO
            sellerId: seller.id,
            type: SaleType.PDV,
            items: [],
            grossAmount: 2000,
            discount: 0,
            netAmount: 2000,
            costAmount: 1000,
            status: SaleStatus.COMPLETED
          }
        })
      ).rejects.toThrow();
    });
  });

  describe('🔴 CRITICAL - Sale com Cliente', () => {
    it('should link sale to client', async () => {
      const store = await createTestStore();
      const email = randomEmail();
      const passwordHash = 'test-hash';

      const seller = await testPrisma.user.create({
        data: {
          email,
          name: 'Vendedor Teste',
          passwordHash,
          role: 'SELLER',
          storeId: store.id,
          isActive: true
        }
      });

      const client = await testPrisma.client.create({
        data: {
          storeId: store.id,
          name: 'Cliente Comprador'
        }
      });

      const sale = await testPrisma.sale.create({
        data: {
          storeId: store.id,
          number: 1,
          sellerId: seller.id,
          clientId: client.id,
          type: SaleType.PDV,
          items: [{ productId: 'p1', name: 'Item', quantity: 1, unitPrice: 1000, total: 1000 }],
          grossAmount: 1000,
          discount: 0,
          netAmount: 1000,
          costAmount: 500,
          status: SaleStatus.COMPLETED
        }
      });

      expect(sale.clientId).toBe(client.id);
    });
  });

  describe('🔴 CRITICAL - Tenant Isolation', () => {
    it('should ONLY see sales from SAME store', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();
      const email1 = randomEmail();
      const email2 = randomEmail();
      const passwordHash = 'test-hash';

      const seller1 = await testPrisma.user.create({
        data: { email: email1, name: 'Seller 1', passwordHash, role: 'SELLER', storeId: store1.id, isActive: true }
      });

      const seller2 = await testPrisma.user.create({
        data: { email: email2, name: 'Seller 2', passwordHash, role: 'SELLER', storeId: store2.id, isActive: true }
      });

      await testPrisma.sale.create({
        data: { storeId: store1.id, number: 1, sellerId: seller1.id, type: SaleType.PDV, items: [], grossAmount: 1000, discount: 0, netAmount: 1000, costAmount: 500, status: SaleStatus.COMPLETED }
      });

      await testPrisma.sale.create({
        data: { storeId: store2.id, number: 1, sellerId: seller2.id, type: SaleType.PDV, items: [], grossAmount: 2000, discount: 0, netAmount: 2000, costAmount: 1000, status: SaleStatus.COMPLETED }
      });

      const store1Sales = await testPrisma.sale.findMany({
        where: { storeId: store1.id }
      });

      expect(store1Sales).toHaveLength(1);
      expect(store1Sales[0].netAmount).toBe(1000);

      const store2Sales = await testPrisma.sale.findMany({
        where: { storeId: store2.id }
      });

      expect(store2Sales).toHaveLength(1);
      expect(store2Sales[0].netAmount).toBe(2000);
    });
  });

  describe('🔴 CRITICAL - Sale Status Transitions', () => {
    it('should update sale status', async () => {
      const store = await createTestStore();
      const email = randomEmail();
      const passwordHash = 'test-hash';

      const seller = await testPrisma.user.create({
        data: { email, name: 'Seller', passwordHash, role: 'SELLER', storeId: store.id, isActive: true }
      });

      const sale = await testPrisma.sale.create({
        data: {
          storeId: store.id, number: 1, sellerId: seller.id, type: SaleType.PDV,
          items: [], grossAmount: 1000, discount: 0, netAmount: 1000, costAmount: 500,
          status: SaleStatus.COMPLETED
        }
      });

      const cancelled = await testPrisma.sale.update({
        where: { id: sale.id },
        data: { status: SaleStatus.CANCELLED }
      });

      expect(cancelled.status).toBe(SaleStatus.CANCELLED);
    });
  });

  describe('🔴 CRITICAL - Idempotency Key', () => {
    it('should prevent duplicate sales with same idempotency key', async () => {
      const store = await createTestStore();
      const email = randomEmail();
      const passwordHash = 'test-hash';
      const idempotencyKey = `sale-${Date.now()}-12345`;

      const seller = await testPrisma.user.create({
        data: { email, name: 'Seller', passwordHash, role: 'SELLER', storeId: store.id, isActive: true }
      });

      await testPrisma.sale.create({
        data: {
          storeId: store.id, number: 1, sellerId: seller.id, type: SaleType.PDV,
          items: [], grossAmount: 1000, discount: 0, netAmount: 1000, costAmount: 500,
          status: SaleStatus.COMPLETED, idempotencyKey
        }
      });

      await expect(
        testPrisma.sale.create({
          data: {
            storeId: store.id, number: 2, sellerId: seller.id, type: SaleType.PDV,
            items: [], grossAmount: 1000, discount: 0, netAmount: 1000, costAmount: 500,
            status: SaleStatus.COMPLETED, idempotencyKey
          }
        })
      ).rejects.toThrow();
    });
  });

  describe('🟡 PERFORMANCE - Create 100 sales sequentially', () => {
    it('should create 100 sales efficiently', async () => {
      const store = await createTestStore();
      const email = randomEmail();
      const passwordHash = 'test-hash';

      const seller = await testPrisma.user.create({
        data: { email, name: 'Seller', passwordHash, role: 'SELLER', storeId: store.id, isActive: true }
      });

      console.log('⏱️ Criando 100 sales...');
      const start = Date.now();

      for (let i = 0; i < 100; i++) {
        await testPrisma.sale.create({
          data: {
            storeId: store.id,
            number: i + 1,
            sellerId: seller.id,
            type: SaleType.PDV,
            items: [{ productId: `p${i}`, name: `Item ${i}`, quantity: 1, unitPrice: 1000 + i, total: 1000 + i }],
            grossAmount: 1000 + i,
            discount: 0,
            netAmount: 1000 + i,
            costAmount: 500 + i,
            status: SaleStatus.COMPLETED
          }
        });
      }

      const elapsed = Date.now() - start;
      console.log(`✅ 100 sales criados em ${elapsed}ms`);

      const count = await testPrisma.sale.count({ where: { storeId: store.id } });
      expect(count).toBe(100);
    });
  });

  describe('🟡 PERFORMANCE - Search sales with filters', () => {
    it('should search sales efficiently', async () => {
      const store = await createTestStore();
      const email = randomEmail();
      const passwordHash = 'test-hash';

      const seller = await testPrisma.user.create({
        data: { email, name: 'Seller', passwordHash, role: 'SELLER', storeId: store.id, isActive: true }
      });

      // Criar 1000 vendas
      console.log('⏱️ Inserindo 1000 vendas...');
      for (let i = 0; i < 1000; i++) {
        await testPrisma.sale.create({
          data: {
            storeId: store.id,
            number: i + 1,
            sellerId: seller.id,
            type: i % 2 === 0 ? SaleType.PDV : SaleType.DEVICE,
            items: [],
            grossAmount: 1000 * (i + 1),
            discount: 0,
            netAmount: 1000 * (i + 1),
            costAmount: 500 * (i + 1),
            status: i % 10 === 0 ? SaleStatus.CANCELLED : SaleStatus.COMPLETED
          }
        });
      }

      // Busca com filtros
      const startFind = Date.now();
      const results = await testPrisma.sale.findMany({
        where: {
          storeId: store.id,
          status: SaleStatus.COMPLETED,
          type: SaleType.PDV
        },
        orderBy: { number: 'desc' },
        take: 50
      });

      const findTime = Date.now() - startFind;
      console.log(`   📊 Busca retornou ${results.length} resultados em ${findTime}ms`);

      expect(results.length).toBeLessThanOrEqual(50);
      results.forEach(s => {
        expect(s.storeId).toBe(store.id);
        expect(s.status).toBe(SaleStatus.COMPLETED);
        expect(s.type).toBe(SaleType.PDV);
      });
    });
  });
});

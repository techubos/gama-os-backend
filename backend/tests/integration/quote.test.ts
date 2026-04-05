/**
 * TESTES INTEGRAIS REAIS DE QUOTES - SEM MOCKS
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { testPrisma, cleanDatabase, createTestStore, randomEmail } from './setup';

const QuoteStatus = {
  DRAFT: 'DRAFT',
  SENT: 'SENT',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  EXPIRED: 'EXPIRED',
  CONVERTED: 'CONVERTED'
} as const;

describe('📋 QUOTE - TESTES INTEGRAIS REAIS (SEM MOCKS)', () => {

  beforeAll(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  describe('🔴 CRITICAL - Quote CRUD', () => {
    it('should create quote with all fields', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const seller = await testPrisma.user.create({
        data: {
          email,
          name: 'Vendedor',
          passwordHash: 'test',
          role: 'SELLER',
          storeId: store.id,
          isActive: true
        }
      });

      const quote = await testPrisma.quote.create({
        data: {
          storeId: store.id,
          number: 1,
          sellerId: seller.id,
          deviceBrand: 'Apple',
          deviceModel: 'iPhone 14',
          deviceImei: '123456789',
          issue: 'Tela quebrada',
          diagnosis: 'Troca de display',
          validUntil: new Date('2026-04-30'),
          status: QuoteStatus.DRAFT,
          notes: 'Orçamento inicial'
        }
      });

      expect(quote.id).toBeDefined();
      expect(quote.number).toBe(1);
      expect(quote.status).toBe(QuoteStatus.DRAFT);
    });

    it('should update quote status', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const seller = await testPrisma.user.create({
        data: {
          email,
          name: 'Vendedor',
          passwordHash: 'test',
          role: 'SELLER',
          storeId: store.id,
          isActive: true
        }
      });

      const quote = await testPrisma.quote.create({
        data: {
          storeId: store.id,
          number: 1,
          sellerId: seller.id,
          status: QuoteStatus.DRAFT
        }
      });

      // DRAFT -> SENT
      const sent = await testPrisma.quote.update({
        where: { id: quote.id },
        data: { status: QuoteStatus.SENT }
      });
      expect(sent.status).toBe(QuoteStatus.SENT);

      // SENT -> APPROVED
      const approved = await testPrisma.quote.update({
        where: { id: quote.id },
        data: { status: QuoteStatus.APPROVED }
      });
      expect(approved.status).toBe(QuoteStatus.APPROVED);
    });
  });

  describe('🔴 CRITICAL - Quote Scenarios', () => {
    it('should create quote with scenarios', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const seller = await testPrisma.user.create({
        data: {
          email,
          name: 'Vendedor',
          passwordHash: 'test',
          role: 'SELLER',
          storeId: store.id,
          isActive: true
        }
      });

      const quote = await testPrisma.quote.create({
        data: {
          storeId: store.id,
          number: 1,
          sellerId: seller.id,
          status: QuoteStatus.DRAFT
        }
      });

      // Criar cenário 1
      const scenario1 = await testPrisma.quoteScenario.create({
        data: {
          storeId: store.id,
          quoteId: quote.id,
          name: 'Opção 1 - Peça Original',
          isRecommended: true,
          grossAmount: 130000,
          discount: 5000,
          netAmount: 125000,
          profit: 30000,
          margin: 24.0
        }
      });

      // Criar cenário 2
      const scenario2 = await testPrisma.quoteScenario.create({
        data: {
          storeId: store.id,
          quoteId: quote.id,
          name: 'Opção 2 - Peça Compatível',
          isRecommended: false,
          grossAmount: 70000,
          discount: 0,
          netAmount: 70000,
          profit: 15000,
          margin: 21.4
        }
      });

      expect(scenario1.quoteId).toBe(quote.id);
      expect(scenario2.quoteId).toBe(quote.id);

      const scenarios = await testPrisma.quoteScenario.findMany({
        where: { quoteId: quote.id }
      });

      expect(scenarios).toHaveLength(2);
    });
  });

  describe('🔴 CRITICAL - Tenant Isolation', () => {
    it('should ONLY see quotes from SAME store', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();
      const email = randomEmail();

      const seller1 = await testPrisma.user.create({
        data: {
          email,
          name: 'Seller',
          passwordHash: 'test',
          role: 'SELLER',
          storeId: store1.id,
          isActive: true
        }
      });

      await testPrisma.quote.create({ data: { storeId: store1.id, number: 1, sellerId: seller1.id, status: QuoteStatus.DRAFT } });
      await testPrisma.quote.create({ data: { storeId: store1.id, number: 2, sellerId: seller1.id, status: QuoteStatus.SENT } });
      await testPrisma.quote.create({ data: { storeId: store2.id, number: 1, sellerId: seller1.id, status: QuoteStatus.APPROVED } });

      const store1Quotes = await testPrisma.quote.findMany({ where: { storeId: store1.id } });
      expect(store1Quotes).toHaveLength(2);

      const store2Quotes = await testPrisma.quote.findMany({ where: { storeId: store2.id } });
      expect(store2Quotes).toHaveLength(1);
      expect(store2Quotes[0].status).toBe(QuoteStatus.APPROVED);
    });
  });

  describe('🟡 PERFORMANCE - Create 100 quotes', () => {
    it('should create 100 quotes efficiently', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const seller = await testPrisma.user.create({
        data: {
          email,
          name: 'Vendedor',
          passwordHash: 'test',
          role: 'SELLER',
          storeId: store.id,
          isActive: true
        }
      });

      console.log('⏱️ Criando 100 quotes...');
      const start = Date.now();

      for (let i = 0; i < 100; i++) {
        await testPrisma.quote.create({
          data: {
            storeId: store.id,
            number: i + 1,
            sellerId: seller.id,
            deviceBrand: `Brand ${i % 5}`,
            deviceModel: `Model ${i}`,
            status: i % 3 === 0 ? QuoteStatus.APPROVED : QuoteStatus.DRAFT
          }
        });
      }

      const elapsed = Date.now() - start;
      console.log(`✅ 100 quotes criados em ${elapsed}ms`);

      const count = await testPrisma.quote.count({ where: { storeId: store.id } });
      expect(count).toBe(100);
    });
  });
});

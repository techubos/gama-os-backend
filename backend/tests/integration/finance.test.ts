/**
 * TESTES INTEGRAIS REAIS DE FINANCES - SEM MOCKS
 * Estes testes usam banco REAL, queries REAL, TODO REAL
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { testPrisma, cleanDatabase, createTestStore, randomEmail } from './setup';

const TransactionType = {
  IN: 'IN',
  OUT: 'OUT',
  TRANSFER: 'TRANSFER'
} as const;

const TransactionStatus = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  CANCELLED: 'CANCELLED'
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

describe('💵 FINANCE - TESTES INTEGRAIS REAIS (SEM MOCKS)', () => {

  beforeAll(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  describe('🔴 CRITICAL - Financial Transactions', () => {
    it('should create financial transaction (IN)', async () => {
      const store = await createTestStore();

      const transaction = await testPrisma.financialTransaction.create({
        data: {
          storeId: store.id,
          type: TransactionType.IN,
          status: TransactionStatus.PENDING,
          description: 'Recebimento de OS #123',
          amount: 150000, // R$ 1.500,00
          originalAmount: 150000,
          dueDate: new Date('2026-04-15'),
          paymentMethod: PaymentMethod.PIX
        }
      });

      expect(transaction.id).toBeDefined();
      expect(transaction.type).toBe(TransactionType.IN);
      expect(transaction.amount).toBe(150000);
      expect(transaction.status).toBe(TransactionStatus.PENDING);
    });

    it('should create financial transaction (OUT)', async () => {
      const store = await createTestStore();

      const transaction = await testPrisma.financialTransaction.create({
        data: {
          storeId: store.id,
          type: TransactionType.OUT,
          status: TransactionStatus.PENDING,
          description: 'Pagamento fornecedor',
          amount: 50000, // R$ 500,00
          dueDate: new Date('2026-04-10')
        }
      });

      expect(transaction.type).toBe(TransactionType.OUT);
      expect(transaction.amount).toBe(50000);
    });

    it('should mark transaction as paid', async () => {
      const store = await createTestStore();

      const transaction = await testPrisma.financialTransaction.create({
        data: {
          storeId: store.id,
          type: TransactionType.IN,
          status: TransactionStatus.PENDING,
          description: 'Recebimento',
          amount: 100000,
          dueDate: new Date()
        }
      });

      const paid = await testPrisma.financialTransaction.update({
        where: { id: transaction.id },
        data: {
          status: TransactionStatus.PAID,
          paidDate: new Date(),
          paymentMethod: PaymentMethod.CREDIT_CARD
        }
      });

      expect(paid.status).toBe(TransactionStatus.PAID);
      expect(paid.paidDate).not.toBeNull();
    });
  });

  describe('🔴 CRITICAL - Tenant Isolation', () => {
    it('should ONLY see transactions from SAME store', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();

      await testPrisma.financialTransaction.create({
        data: { storeId: store1.id, type: TransactionType.IN, status: TransactionStatus.PAID, description: 'Store1', amount: 1000, dueDate: new Date() }
      });
      await testPrisma.financialTransaction.create({
        data: { storeId: store1.id, type: TransactionType.IN, status: TransactionStatus.PAID, description: 'Store1 #2', amount: 2000, dueDate: new Date() }
      });
      await testPrisma.financialTransaction.create({
        data: { storeId: store2.id, type: TransactionType.OUT, status: TransactionStatus.PAID, description: 'Store2', amount: 500, dueDate: new Date() }
      });

      const store1Tx = await testPrisma.financialTransaction.findMany({
        where: { storeId: store1.id }
      });

      expect(store1Tx).toHaveLength(2);
      expect(store1Tx.every(t => t.storeId === store1.id)).toBe(true);

      const store2Tx = await testPrisma.financialTransaction.findMany({
        where: { storeId: store2.id }
      });

      expect(store2Tx).toHaveLength(1);
      expect(store2Tx[0].description).toBe('Store2');
    });
  });

  describe('🔴 CRITICAL - Transaction Categories', () => {
    it('should link transaction to category', async () => {
      const store = await createTestStore();

      const category = await testPrisma.transactionCategory.create({
        data: {
          storeId: store.id,
          name: 'Receitas de Serviço',
          type: TransactionType.IN,
          isActive: true
        }
      });

      const transaction = await testPrisma.financialTransaction.create({
        data: {
          storeId: store.id,
          type: TransactionType.IN,
          status: TransactionStatus.PENDING,
          description: 'Serviço de reparo',
          amount: 200000,
          dueDate: new Date(),
          categoryId: category.id
        }
      });

      expect(transaction.categoryId).toBe(category.id);

      const withCategory = await testPrisma.financialTransaction.findUnique({
        where: { id: transaction.id },
        include: { category: true }
      });

      expect(withCategory?.category?.name).toBe('Receitas de Serviço');
    });
  });

  describe('🔴 CRITICAL - Bank Accounts', () => {
    it('should link transaction to bank account', async () => {
      const store = await createTestStore();

      const account = await testPrisma.bankAccount.create({
        data: {
          storeId: store.id,
          name: 'Conta Principal',
          type: 'BANK',
          balance: 0,
          isActive: true
        }
      });

      const transaction = await testPrisma.financialTransaction.create({
        data: {
          storeId: store.id,
          type: TransactionType.IN,
          status: TransactionStatus.PENDING,
          description: 'Depósito',
          amount: 500000,
          dueDate: new Date(),
          accountId: account.id
        }
      });

      expect(transaction.accountId).toBe(account.id);
    });
  });

  describe('🟡 PERFORMANCE - Create 500 transactions', () => {
    it('should create 500 transactions efficiently', async () => {
      const store = await createTestStore();

      console.log('⏱️ Criando 500 transações...');
      const start = Date.now();

      for (let i = 0; i < 500; i++) {
        await testPrisma.financialTransaction.create({
          data: {
            storeId: store.id,
            type: i % 2 === 0 ? TransactionType.IN : TransactionType.OUT,
            status: TransactionStatus.PENDING,
            description: `Transação ${i}`,
            amount: 1000 * (i + 1),
            dueDate: new Date(Date.now() + i * 86400000) // dias diferentes
          }
        });
      }

      const elapsed = Date.now() - start;
      console.log(`✅ 500 transações criados em ${elapsed}ms`);

      const count = await testPrisma.financialTransaction.count({ where: { storeId: store.id } });
      expect(count).toBe(500);
    });
  });

  describe('🟡 PERFORMANCE - Search with 3000 transactions', () => {
    it('should search transactions efficiently', async () => {
      const store = await createTestStore();

      console.log('⏱️ Inserindo 3000 transações...');

      const transactions = Array(3000).fill(null).map((_, i) => ({
        storeId: store.id,
        type: i % 3 === 0 ? TransactionType.IN : i % 3 === 1 ? TransactionType.OUT : TransactionType.TRANSFER,
        status: i % 10 === 0 ? TransactionStatus.PAID : TransactionStatus.PENDING,
        description: `Transação ${i}`,
        amount: 1000 + i * 100,
        dueDate: new Date(Date.now() + i * 86400000)
      }));

      await testPrisma.financialTransaction.createMany({ data: transactions });

      console.log('   ✅ 3000 transações inseridas');

      // Busca com filtros
      const startFind = Date.now();
      const results = await testPrisma.financialTransaction.findMany({
        where: {
          storeId: store.id,
          type: TransactionType.IN,
          status: TransactionStatus.PENDING
        },
        orderBy: { dueDate: 'asc' },
        take: 100
      });

      const findTime = Date.now() - startFind;
      console.log(`   📊 Busca retornou ${results.length} resultados em ${findTime}ms`);

      expect(results.length).toBeLessThanOrEqual(100);
      results.forEach(t => {
        expect(t.storeId).toBe(store.id);
        expect(t.type).toBe(TransactionType.IN);
      });
    });
  });

  describe('🔴 CRITICAL - Financial Period', () => {
    it('should create and manage financial period', async () => {
      const store = await createTestStore();

      const period = await testPrisma.financialPeriod.create({
        data: {
          storeId: store.id,
          month: 4,
          year: 2026,
          status: 'OPEN'
        }
      });

      expect(period.month).toBe(4);
      expect(period.year).toBe(2026);
      expect(period.status).toBe('OPEN');

      // Fechar período
      const closed = await testPrisma.financialPeriod.update({
        where: { id: period.id },
        data: { status: 'CLOSED', closedAt: new Date() }
      });

      expect(closed.status).toBe('CLOSED');
    });
  });
});

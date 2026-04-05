/**
 * TESTES INTEGRAIS REAIS DE TASK, GOAL, WARRANTY, SUGGESTION - SEM MOCKS
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { testPrisma, cleanDatabase, createTestStore, randomEmail } from './setup';

describe('📋 TASK, GOAL, WARRANTY, SUGGESTION - TESTES INTEGRAIS REAIS', () => {

  beforeAll(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  // ==================== TASK ====================
  describe('📋 TASK', () => {
    it('should create task', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const user = await testPrisma.user.create({
        data: { email, name: 'User', passwordHash: 'test', role: 'MANAGER', storeId: store.id, isActive: true }
      });

      const task = await testPrisma.task.create({
        data: {
          storeId: store.id,
          number: 1,
          type: 'OPERATIONAL',
          title: 'Instalar sistema',
          description: 'Instalar sistema novo',
          assigneeId: user.id,
          createdBy: user.id,
          priority: 'HIGH',
          status: 'PENDING'
        }
      });

      expect(task.id).toBeDefined();
      expect(task.title).toBe('Instalar sistema');
      expect(task.status).toBe('PENDING');
    });

    it('should update task status', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const user = await testPrisma.user.create({
        data: { email, name: 'User', passwordHash: 'test', role: 'MANAGER', storeId: store.id, isActive: true }
      });

      const task = await testPrisma.task.create({
        data: {
          storeId: store.id,
          number: 1,
          type: 'OPERATIONAL',
          title: 'Tarefa',
          assigneeId: user.id,
          createdBy: user.id,
          status: 'PENDING'
        }
      });

      const updated = await testPrisma.task.update({
        where: { id: task.id },
        data: { status: 'IN_PROGRESS' }
      });

      expect(updated.status).toBe('IN_PROGRESS');
    });

    it('should isolate tasks by tenant', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();
      const email = randomEmail();

      const user1 = await testPrisma.user.create({
        data: { email, name: 'User', passwordHash: 'test', role: 'MANAGER', storeId: store1.id, isActive: true }
      });

      await testPrisma.task.create({ data: { storeId: store1.id, number: 1, type: 'OPERATIONAL', title: 'Store1 Task', assigneeId: user1.id, createdBy: user1.id } });
      await testPrisma.task.create({ data: { storeId: store2.id, number: 1, type: 'OPERATIONAL', title: 'Store2 Task', assigneeId: user1.id, createdBy: user1.id } });

      const store1Tasks = await testPrisma.task.findMany({ where: { storeId: store1.id } });
      expect(store1Tasks).toHaveLength(1);
      expect(store1Tasks[0].title).toBe('Store1 Task');
    });
  });

  // ==================== GOAL ====================
  describe('🎯 GOAL', () => {
    it('should create goal', async () => {
      const store = await createTestStore();

      const goal = await testPrisma.goal.create({
        data: {
          storeId: store.id,
          type: 'REVENUE',
          period: 'MONTHLY',
          target: 10000000,
          achieved: 0,
          startDate: new Date('2026-04-01'),
          endDate: new Date('2026-04-30')
        }
      });

      expect(goal.id).toBeDefined();
      expect(goal.target).toBe(10000000);
    });

    it('should update goal progress', async () => {
      const store = await createTestStore();

      const goal = await testPrisma.goal.create({
        data: {
          storeId: store.id,
          type: 'REVENUE',
          period: 'MONTHLY',
          target: 1000000,
          achieved: 0,
          startDate: new Date(),
          endDate: new Date(Date.now() + 30 * 86400000)
        }
      });

      const updated = await testPrisma.goal.update({
        where: { id: goal.id },
        data: { achieved: 500000 }
      });

      expect(updated.achieved).toBe(500000);
    });
  });

  // ==================== WARRANTY ====================
  describe('🛡️ WARRANTY', () => {
    it('should create warranty', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const seller = await testPrisma.user.create({
        data: { email, name: 'Seller', passwordHash: 'test', role: 'SELLER', storeId: store.id, isActive: true }
      });

      const client = await testPrisma.client.create({
        data: { storeId: store.id, name: 'Cliente Warranty' }
      });

      const warranty = await testPrisma.warranty.create({
        data: {
          storeId: store.id,
          sellerId: seller.id,
          clientId: client.id,
          type: 'SERVICE',
          description: 'Garantia de serviço de reparo',
          startDate: new Date(),
          endDate: new Date(Date.now() + 90 * 86400000),
          status: 'ACTIVE'
        }
      });

      expect(warranty.id).toBeDefined();
      expect(warranty.status).toBe('ACTIVE');
    });
  });

  // ==================== SUGGESTION ====================
  describe('💡 SUGGESTION', () => {
    it('should create suggestion', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const user = await testPrisma.user.create({
        data: { email, name: 'User', passwordHash: 'test', role: 'VIEWER', storeId: store.id, isActive: true }
      });

      const suggestion = await testPrisma.suggestion.create({
        data: {
          storeId: store.id,
          authorId: user.id,
          title: 'Nova funcionalidade',
          description: 'Adicionar dark mode',
          category: 'FEATURE',
          status: 'OPEN'
        }
      });

      expect(suggestion.id).toBeDefined();
      expect(suggestion.title).toBe('Nova funcionalidade');
      expect(suggestion.status).toBe('OPEN');
    });

    it('should vote on suggestion', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const user = await testPrisma.user.create({
        data: { email, name: 'User', passwordHash: 'test', role: 'VIEWER', storeId: store.id, isActive: true }
      });

      const suggestion = await testPrisma.suggestion.create({
        data: {
          storeId: store.id,
          authorId: user.id,
          title: 'Sugestão para Votar',
          description: 'Conteúdo',
          category: 'FEATURE',
          status: 'OPEN'
        }
      });

      const vote = await testPrisma.suggestionVote.create({
        data: {
          suggestionId: suggestion.id,
          userId: user.id
        }
      });

      expect(vote.suggestionId).toBe(suggestion.id);
    });
  });

  // ==================== PERFORMANCE ====================
  describe('🟡 PERFORMANCE', () => {
    it('should create 100 tasks efficiently', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const user = await testPrisma.user.create({
        data: { email, name: 'User', passwordHash: 'test', role: 'MANAGER', storeId: store.id, isActive: true }
      });

      console.log('⏱️ Criando 100 tasks...');
      const start = Date.now();

      for (let i = 0; i < 100; i++) {
        await testPrisma.task.create({
          data: {
            storeId: store.id,
            number: i + 1,
            type: 'OPERATIONAL',
            title: `Task ${i}`,
            assigneeId: user.id,
            createdBy: user.id,
            status: i % 2 === 0 ? 'PENDING' : 'IN_PROGRESS'
          }
        });
      }

      const elapsed = Date.now() - start;
      console.log(`✅ 100 tasks criados em ${elapsed}ms`);

      const count = await testPrisma.task.count({ where: { storeId: store.id } });
      expect(count).toBe(100);
    });
  });
});

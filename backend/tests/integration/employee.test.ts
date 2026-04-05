/**
 * TESTES INTEGRAIS REAIS DE EMPLOYEE - SEM MOCKS
 * Estes testes usam banco REAL, queries REAL, TODO REAL
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import bcrypt from 'bcryptjs';
import { Decimal } from '@prisma/client/runtime/library';
import { testPrisma, cleanDatabase, createTestStore, randomEmail } from './setup';

// Roles como strings - o Prisma aceita strings para enums
// UserRole enum: SUPER_ADMIN, OWNER, MANAGER, TECHNICIAN, CASHIER, SELLER, TECHNICIAN_SELLER, STOCKIST, VIEWER, FINANCIAL, DEV
const OWNER = 'OWNER';
const MANAGER = 'MANAGER';
const TECHNICIAN = 'TECHNICIAN';
const SELLER = 'SELLER';

describe('👹 EMPLOYEE - TESTES INTEGRAIS REAIS (SEM MOCKS)', () => {

  beforeAll(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  describe('🔴 CRITICAL - Criação de Employee', () => {
    it('should create employee with REAL password hashing', async () => {
      const store = await createTestStore();
      const email = randomEmail();
      const rawPassword = 'SenhaForte123!';

      const passwordHash = await bcrypt.hash(rawPassword, 10);

      const user = await testPrisma.user.create({
        data: {
          email,
          name: 'João Silva',
          passwordHash,
          role: TECHNICIAN,
          storeId: store.id,
          isActive: true,
          baseSalary: 300000
        }
      });

      expect(user.id).toBeDefined();
      expect(user.email).toBe(email);

      const isValid = await bcrypt.compare(rawPassword, user.passwordHash!);
      expect(isValid).toBe(true);

      const isInvalid = await bcrypt.compare('wrongpassword', user.passwordHash!);
      expect(isInvalid).toBe(false);
    });

    it('should FAIL when creating user with SAME email in SAME store - CONSTRAINT TEST', async () => {
      const store = await createTestStore();
      const email = randomEmail();
      const passwordHash = await bcrypt.hash('Teste123!', 10);

      await testPrisma.user.create({
        data: {
          email,
          name: 'User 1',
          passwordHash,
          role: OWNER,
          storeId: store.id,
          isActive: true
        }
      });

      await expect(
        testPrisma.user.create({
          data: {
            email,
            name: 'User 2',
            passwordHash,
            role: OWNER,
            storeId: store.id,
            isActive: true
          }
        })
      ).rejects.toThrow();
    });

    it('should allow SAME email in DIFFERENT stores - multi-tenant check', async () => {
      const email = randomEmail();
      const passwordHash = await bcrypt.hash('Teste123!', 10);

      const store1 = await createTestStore();
      const user1 = await testPrisma.user.create({
        data: {
          email,
          name: 'User Store 1',
          passwordHash,
          role: OWNER,
          storeId: store1.id,
          isActive: true
        }
      });

      const store2 = await createTestStore();
      const user2 = await testPrisma.user.create({
        data: {
          email,
          name: 'User Store 2',
          passwordHash,
          role: OWNER,
          storeId: store2.id,
          isActive: true
        }
      });

      expect(user1.id).not.toBe(user2.id);
      expect(user1.storeId).not.toBe(user2.storeId);
    });

    it('should store baseSalary in CENTAVOS correctly', async () => {
      const store = await createTestStore();
      const passwordHash = await bcrypt.hash('Teste123!', 10);

      const user = await testPrisma.user.create({
        data: {
          email: randomEmail(),
          name: 'Tech Salary',
          passwordHash,
          role: TECHNICIAN,
          storeId: store.id,
          isActive: true,
          baseSalary: 4999900
        }
      });

      const found = await testPrisma.user.findUnique({ where: { id: user.id } });
      expect(found?.baseSalary).toBe(4999900);
    });
  });

  describe('🔴 CRITICAL - Commission Rules', () => {
    it('should create commission rule linked to employee', async () => {
      const store = await createTestStore();
      const passwordHash = await bcrypt.hash('Teste123!', 10);

      const employee = await testPrisma.user.create({
        data: {
          email: randomEmail(),
          name: 'Vendedor Commissionado',
          passwordHash,
          role: SELLER,
          storeId: store.id,
          isActive: true
        }
      });

      const rule = await testPrisma.commissionRule.create({
        data: {
          storeId: store.id,
          userId: employee.id,
          module: 'SALES',
          type: 'PERCENTAGE',
          value: new Decimal(10),
          isActive: true
        }
      });

      expect(rule.userId).toBe(employee.id);
      expect(rule.value.toString()).toBe('10');
    });

    it('should get commission rules for specific employee', async () => {
      const store = await createTestStore();
      const passwordHash = await bcrypt.hash('Teste123!', 10);

      const emp1 = await testPrisma.user.create({
        data: { email: randomEmail(), name: 'Emp 1', passwordHash, role: SELLER, storeId: store.id, isActive: true }
      });
      const emp2 = await testPrisma.user.create({
        data: { email: randomEmail(), name: 'Emp 2', passwordHash, role: SELLER, storeId: store.id, isActive: true }
      });

      await testPrisma.commissionRule.create({
        data: {
          storeId: store.id,
          userId: emp1.id,
          module: 'SALES',
          type: 'PERCENTAGE',
          value: new Decimal(5),
          isActive: true
        }
      });

      await testPrisma.commissionRule.create({
        data: {
          storeId: store.id,
          userId: null,
          module: 'SALES',
          type: 'PERCENTAGE',
          value: new Decimal(3),
          isActive: true
        }
      });

      const emp1Rules = await testPrisma.commissionRule.findMany({
        where: { storeId: store.id, userId: emp1.id, isActive: true }
      });
      expect(emp1Rules).toHaveLength(1);
      expect(emp1Rules[0].value.toString()).toBe('5');
    });
  });

  describe('🔴 CRITICAL - Tenant Isolation', () => {
    it('should ONLY see users from SAME store', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();
      const passwordHash = await bcrypt.hash('Teste123!', 10);

      await testPrisma.user.create({
        data: { email: randomEmail(), name: 'Store1 User 1', passwordHash, role: OWNER, storeId: store1.id, isActive: true }
      });
      await testPrisma.user.create({
        data: { email: randomEmail(), name: 'Store1 User 2', passwordHash, role: TECHNICIAN, storeId: store1.id, isActive: true }
      });
      await testPrisma.user.create({
        data: { email: randomEmail(), name: 'Store2 User 1', passwordHash, role: OWNER, storeId: store2.id, isActive: true }
      });

      const store1Users = await testPrisma.user.findMany({
        where: { storeId: store1.id, isActive: true }
      });

      expect(store1Users).toHaveLength(2);
      expect(store1Users.every(u => u.storeId === store1.id)).toBe(true);

      const store2Users = await testPrisma.user.findMany({
        where: { storeId: store2.id, isActive: true }
      });

      expect(store2Users).toHaveLength(1);
      expect(store2Users[0].name).toBe('Store2 User 1');
    });

    it('should NOT allow access to employee from different store', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();
      const passwordHash = await bcrypt.hash('Teste123!', 10);

      const employee = await testPrisma.user.create({
        data: {
          email: randomEmail(),
          name: 'Employee Store 2',
          passwordHash,
          role: TECHNICIAN,
          storeId: store2.id,
          isActive: true
        }
      });

      const found = await testPrisma.user.findFirst({
        where: { id: employee.id, storeId: store1.id }
      });

      expect(found).toBeNull();
    });
  });

  describe('🟡 PERFORMANCE - Create 100 employees sequentially', () => {
    it('should create 100 employees efficiently', async () => {
      const store = await createTestStore();
      const passwordHash = await bcrypt.hash('Teste123!', 10);

      console.log('⏱️ Criando 100 employees...');
      const start = Date.now();

      for (let i = 0; i < 100; i++) {
        await testPrisma.user.create({
          data: {
            email: randomEmail(),
            name: `Employee ${i.toString().padStart(3, '0')}`,
            passwordHash,
            role: i % 3 === 0 ? OWNER : i % 3 === 1 ? TECHNICIAN : SELLER,
            storeId: store.id,
            isActive: true,
            baseSalary: 2000000 + i * 1000
          }
        });
      }

      const elapsed = Date.now() - start;
      console.log(`✅ 100 employees criados em ${elapsed}ms`);

      const count = await testPrisma.user.count({
        where: { storeId: store.id, isActive: true }
      });
      expect(count).toBe(100);
    });
  });
});

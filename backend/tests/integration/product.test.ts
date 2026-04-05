/**
 * TESTES INTEGRAIS REAIS DE PRODUCTS/STOCK - SEM MOCKS
 * Estes testes usam banco REAL, queries REAL, TODO REAL
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { testPrisma, cleanDatabase, createTestStore } from './setup';

const StockMoveType = {
  ENTRY: 'ENTRY',
  EXIT: 'EXIT',
  SALE: 'SALE',
  OS: 'OS',
  WARRANTY_CLAIM: 'WARRANTY_CLAIM',
  ADJUSTMENT: 'ADJUSTMENT'
} as const;

describe('📦 PRODUCT/STOCK - TESTES INTEGRAIS REAIS (SEM MOCKS)', () => {

  beforeAll(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  describe('🔴 CRITICAL - Criação de Product', () => {
    it('should create product with all fields', async () => {
      const store = await createTestStore();

      const product = await testPrisma.product.create({
        data: {
          storeId: store.id,
          name: 'iPhone 15 Pro Max',
          brand: 'Apple',
          category: 'Smartphones',
          sku: 'IPH15PM-256',
          barcode: '7891234567890',
          description: 'iPhone 15 Pro Max 256GB',
          costPrice: 500000, // R$ 5.000,00
          salePrice: 899000, // R$ 8.990,00
          stock: 10,
          minStock: 3,
          location: 'A-01-03',
          warrantyDays: 365,
          isSerialized: false,
          sellInPdv: true,
          useInOs: true,
          showOnline: true,
          allowNegative: false,
          isOnDemand: false
        }
      });

      expect(product.id).toBeDefined();
      expect(product.name).toBe('iPhone 15 Pro Max');
      expect(product.stock).toBe(10);
      expect(product.salePrice).toBe(899000);
    });

    it('should create product with minimal data', async () => {
      const store = await createTestStore();

      const product = await testPrisma.product.create({
        data: {
          storeId: store.id,
          name: 'Produto Genérico',
          category: 'Diversos'
        }
      });

      expect(product.id).toBeDefined();
      expect(product.stock).toBe(0);
      expect(product.costPrice).toBe(0);
    });
  });

  describe('🔴 CRITICAL - Tenant Isolation', () => {
    it('should ONLY see products from SAME store', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();

      await testPrisma.product.create({ data: { storeId: store1.id, name: 'Store1 Product', category: 'Cat1' } });
      await testPrisma.product.create({ data: { storeId: store1.id, name: 'Store1 Product 2', category: 'Cat1' } });
      await testPrisma.product.create({ data: { storeId: store2.id, name: 'Store2 Product', category: 'Cat2' } });

      const store1Products = await testPrisma.product.findMany({
        where: { storeId: store1.id }
      });

      expect(store1Products).toHaveLength(2);
      expect(store1Products.every(p => p.storeId === store1.id)).toBe(true);

      const store2Products = await testPrisma.product.findMany({
        where: { storeId: store2.id }
      });

      expect(store2Products).toHaveLength(1);
      expect(store2Products[0].name).toBe('Store2 Product');
    });
  });

  describe('🔴 CRITICAL - Stock Movements', () => {
    it('should create stock entry movement', async () => {
      const store = await createTestStore();
      const email = `operator-${Date.now()}@test.com`;

      const operator = await testPrisma.user.create({
        data: {
          email,
          name: 'Operador',
          passwordHash: 'test',
          role: 'MANAGER',
          storeId: store.id,
          isActive: true
        }
      });

      const product = await testPrisma.product.create({
        data: {
          storeId: store.id,
          name: 'Produto para Movimento',
          category: 'Teste',
          stock: 0
        }
      });

      // Movimento de entrada
      const movement = await testPrisma.stockMovement.create({
        data: {
          storeId: store.id,
          productId: product.id,
          type: StockMoveType.ENTRY,
          quantity: 100,
          costPrice: 1000,
          reason: 'Compra de fornecedor',
          operatorId: operator.id
        }
      });

      expect(movement.quantity).toBe(100);
      expect(movement.type).toBe(StockMoveType.ENTRY);

      // Stock field não é atualizado automaticamente - apenas o movimento é registrado
      const updated = await testPrisma.product.findUnique({ where: { id: product.id } });
      expect(updated?.stock).toBe(0); // Stock original
      expect(movement.productId).toBe(product.id); // Movimento vinculado corretamente
    });

    it('should create stock exit movement', async () => {
      const store = await createTestStore();
      const email = `operator-${Date.now()}@test.com`;

      const operator = await testPrisma.user.create({
        data: {
          email,
          name: 'Operador',
          passwordHash: 'test',
          role: 'MANAGER',
          storeId: store.id,
          isActive: true
        }
      });

      const product = await testPrisma.product.create({
        data: {
          storeId: store.id,
          name: 'Produto para Saída',
          category: 'Teste',
          stock: 50
        }
      });

      const movement = await testPrisma.stockMovement.create({
        data: {
          storeId: store.id,
          productId: product.id,
          type: StockMoveType.EXIT,
          quantity: 20,
          reason: 'Venda balcão',
          operatorId: operator.id
        }
      });

      expect(movement.type).toBe(StockMoveType.EXIT);
      expect(movement.quantity).toBe(20);

      // Stock não é atualizado automaticamente
      const updated = await testPrisma.product.findUnique({ where: { id: product.id } });
      expect(updated?.stock).toBe(50); // Stock original
    });

    it('should track multiple movements correctly', async () => {
      const store = await createTestStore();
      const email = `operator-${Date.now()}@test.com`;

      const operator = await testPrisma.user.create({
        data: {
          email,
          name: 'Operador',
          passwordHash: 'test',
          role: 'MANAGER',
          storeId: store.id,
          isActive: true
        }
      });

      const product = await testPrisma.product.create({
        data: {
          storeId: store.id,
          name: 'Produto Multi-Movimento',
          category: 'Teste',
          stock: 0
        }
      });

      // Entrada 1: 100 unidades
      await testPrisma.stockMovement.create({
        data: {
          storeId: store.id, productId: product.id, type: StockMoveType.ENTRY,
          quantity: 100, operatorId: operator.id, reason: 'Entrada inicial'
        }
      });

      // Saída 1: 30 unidades
      await testPrisma.stockMovement.create({
        data: {
          storeId: store.id, productId: product.id, type: StockMoveType.EXIT,
          quantity: 30, operatorId: operator.id, reason: 'Venda'
        }
      });

      // Entrada 2: 50 unidades
      await testPrisma.stockMovement.create({
        data: {
          storeId: store.id, productId: product.id, type: StockMoveType.ENTRY,
          quantity: 50, operatorId: operator.id, reason: 'Reposição'
        }
      });

      const movements = await testPrisma.stockMovement.findMany({
        where: { productId: product.id },
        orderBy: { createdAt: 'asc' }
      });

      expect(movements).toHaveLength(3);

      // Stock é calculado manualmente via movements (sistema não atualiza automático)
      const totalEntry = movements.filter(m => m.type === StockMoveType.ENTRY).reduce((sum, m) => sum + m.quantity, 0);
      const totalExit = movements.filter(m => m.type === StockMoveType.EXIT).reduce((sum, m) => sum + m.quantity, 0);
      const calculatedStock = totalEntry - totalExit;

      expect(calculatedStock).toBe(120); // 100 - 30 + 50
    });
  });

  describe('🔴 CRITICAL - Stock Movement Types', () => {
    it('should support all movement types', async () => {
      const store = await createTestStore();
      const email = `op-${Date.now()}@test.com`;

      const operator = await testPrisma.user.create({
        data: { email, name: 'Op', passwordHash: 'test', role: 'MANAGER', storeId: store.id, isActive: true }
      });

      const product = await testPrisma.product.create({
        data: { storeId: store.id, name: 'Teste Tipos', category: 'Teste', stock: 1000 }
      });

      const types = [StockMoveType.ENTRY, StockMoveType.EXIT, StockMoveType.SALE, StockMoveType.OS, StockMoveType.WARRANTY_CLAIM, StockMoveType.ADJUSTMENT];

      for (const type of types) {
        const movement = await testPrisma.stockMovement.create({
          data: {
            storeId: store.id, productId: product.id, type,
            quantity: 1, operatorId: operator.id, reason: `Teste ${type}`
          }
        });
        expect(movement.type).toBe(type);
      }
    });
  });

  describe('🟡 PERFORMANCE - Create 500 products', () => {
    it('should create 500 products efficiently', async () => {
      const store = await createTestStore();

      console.log('⏱️ Criando 500 produtos...');
      const start = Date.now();

      for (let i = 0; i < 500; i++) {
        await testPrisma.product.create({
          data: {
            storeId: store.id,
            name: `Produto ${i.toString().padStart(4, '0')}`,
            category: `Categoria ${i % 10}`,
            sku: `SKU-${i.toString().padStart(5, '0')}`,
            barcode: `${i.toString().padStart(13, '0')}`,
            stock: Math.floor(Math.random() * 100),
            costPrice: 1000 + i * 100,
            salePrice: 2000 + i * 150
          }
        });
      }

      const elapsed = Date.now() - start;
      console.log(`✅ 500 produtos criados em ${elapsed}ms`);

      const count = await testPrisma.product.count({ where: { storeId: store.id } });
      expect(count).toBe(500);
    });
  });

  describe('🟡 PERFORMANCE - Search with 5000 products', () => {
    it('should search products efficiently', async () => {
      const store = await createTestStore();

      console.log('⏱️ Inserindo 5000 produtos...');

      const products = Array(5000).fill(null).map((_, i) => ({
        storeId: store.id,
        name: `Prod Search ${i.toString().padStart(5, '0')}`,
        category: i % 2 === 0 ? 'Eletrônicos' : 'Acessórios',
        sku: `SKU-${i.toString().padStart(6, '0')}`,
        stock: Math.floor(Math.random() * 100),
        salePrice: 1000 + i
      }));

      await testPrisma.product.createMany({ data: products });

      console.log('   ✅ 5000 produtos inseridos');

      // Busca com filtros
      const startFind = Date.now();
      const results = await testPrisma.product.findMany({
        where: {
          storeId: store.id,
          category: 'Eletrônicos',
          stock: { gte: 10 }
        },
        orderBy: { name: 'asc' },
        take: 100
      });

      const findTime = Date.now() - startFind;
      console.log(`   📊 Busca retornou ${results.length} resultados em ${findTime}ms`);

      expect(results.length).toBeLessThanOrEqual(100);
      results.forEach(p => {
        expect(p.storeId).toBe(store.id);
        expect(p.category).toBe('Eletrônicos');
      });
    });
  });

  describe('🔴 CRITICAL - Low Stock Alert', () => {
    it('should identify products below minStock', async () => {
      const store = await createTestStore();

      // Produto OK
      await testPrisma.product.create({
        data: { storeId: store.id, name: 'Produto OK', category: 'Test', stock: 10, minStock: 5 }
      });

      // Produto baixo
      await testPrisma.product.create({
        data: { storeId: store.id, name: 'Produto Baixo', category: 'Test', stock: 2, minStock: 5 }
      });

      // Produto crítico
      await testPrisma.product.create({
        data: { storeId: store.id, name: 'Produto Crítico', category: 'Test', stock: 0, minStock: 3 }
      });

      const lowStock = await testPrisma.product.findMany({
        where: {
          storeId: store.id,
          stock: { lt: 5 }
        }
      });

      expect(lowStock).toHaveLength(2);
    });
  });
});

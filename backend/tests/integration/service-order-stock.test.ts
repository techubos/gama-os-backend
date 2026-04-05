/**
 * TESTES DE SERVICE ORDER STOCK - REAIS SEM MOCKS
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { testPrisma, cleanDatabase, createTestStore, randomEmail } from './setup';
import { ServiceOrderService } from '../../src/modules/service-orders/service-order.service.js';

describe('ServiceOrder Stock Reconciliation', () => {

  beforeAll(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  it('Scenario 1: Creating OS should decrement stock', async () => {
    const store = await createTestStore();
    const email = randomEmail();

    const user = await testPrisma.user.create({
      data: {
        email,
        name: 'Tecnico',
        passwordHash: 'hash',
        role: 'TECHNICIAN',
        storeId: store.id,
        isActive: true
      }
    });

    const client = await testPrisma.client.create({
      data: { storeId: store.id, name: 'Client Stock' }
    });

    // Criar produto com estoque inicial
    const product = await testPrisma.product.create({
      data: {
        storeId: store.id,
        name: 'Screen iPhone 13',
        salePrice: 100000,
        costPrice: 50000,
        stock: 10,
        category: 'Parts'
      }
    });

    // Criar Financial Period aberto
    await testPrisma.financialPeriod.create({
      data: { storeId: store.id, month: 4, year: 2026, status: 'OPEN' }
    });

    // Criar OS com item de serviço usando produto
    const os = await ServiceOrderService.create(store.id, user.id, {
      clientId: client.id,
      priority: 'NORMAL',
      reportedIssue: 'Broken screen',
      laborCost: 10000,
      partsCost: 0,
      discount: 0,
      additionalCost: 0,
      warrantyDays: 90,
      serviceItems: [
        { name: 'Screen Replacement', price: 100000, costPrice: 50000, productId: product.id, quantity: 1 }
      ]
    } as any);

    // Verificar que estoque decrementou
    const updatedProduct = await testPrisma.product.findUnique({ where: { id: product.id } });
    expect(updatedProduct?.stock).toBe(9);

    // Verificar movimento de estoque
    const movement = await testPrisma.stockMovement.findFirst({
      where: { storeId: store.id, referenceId: os.id, type: 'OS', productId: product.id }
    });
    expect(movement).toBeDefined();
    expect(movement?.quantity).toBe(1);
  });

  it('Scenario 2: Removing item from OS should increment stock back', async () => {
    const store = await createTestStore();
    const email = randomEmail();

    const user = await testPrisma.user.create({
      data: {
        email,
        name: 'Tecnico',
        passwordHash: 'hash',
        role: 'TECHNICIAN',
        storeId: store.id,
        isActive: true
      }
    });

    const client = await testPrisma.client.create({
      data: { storeId: store.id, name: 'Client Stock 2' }
    });

    const product = await testPrisma.product.create({
      data: {
        storeId: store.id,
        name: 'Screen iPhone 14',
        salePrice: 100000,
        costPrice: 50000,
        stock: 10,
        category: 'Parts'
      }
    });

    // Criar Financial Period aberto
    await testPrisma.financialPeriod.create({
      data: { storeId: store.id, month: 4, year: 2026, status: 'OPEN' }
    });

    // Criar OS com item
    const os = await ServiceOrderService.create(store.id, user.id, {
      clientId: client.id,
      priority: 'NORMAL',
      reportedIssue: 'Broken screen',
      laborCost: 10000,
      warrantyDays: 90,
      serviceItems: [
        { name: 'Screen Replacement', price: 100000, costPrice: 50000, productId: product.id, quantity: 1 }
      ]
    } as any);

    // Verificar estoque após criação
    let updatedProduct = await testPrisma.product.findUnique({ where: { id: product.id } });
    expect(updatedProduct?.stock).toBe(9);

    // Atualizar OS removendo items
    await ServiceOrderService.update(store.id, os.id, user.id, {
      serviceItems: []
    } as any);

    // Verificar estoque restaurado
    updatedProduct = await testPrisma.product.findUnique({ where: { id: product.id } });
    expect(updatedProduct?.stock).toBe(10);
  });

  it('Scenario 3: Replacing product in OS item', async () => {
    const store = await createTestStore();
    const email = randomEmail();

    const user = await testPrisma.user.create({
      data: {
        email,
        name: 'Tecnico',
        passwordHash: 'hash',
        role: 'TECHNICIAN',
        storeId: store.id,
        isActive: true
      }
    });

    const client = await testPrisma.client.create({
      data: { storeId: store.id, name: 'Client Stock 3' }
    });

    const product1 = await testPrisma.product.create({
      data: {
        storeId: store.id,
        name: 'Screen P1',
        salePrice: 100000,
        costPrice: 50000,
        stock: 10,
        category: 'Parts'
      }
    });

    const product2 = await testPrisma.product.create({
      data: {
        storeId: store.id,
        name: 'Screen P2',
        salePrice: 80000,
        costPrice: 40000,
        stock: 10,
        category: 'Parts'
      }
    });

    // Criar Financial Period aberto
    await testPrisma.financialPeriod.create({
      data: { storeId: store.id, month: 4, year: 2026, status: 'OPEN' }
    });

    // Criar OS com P1
    const os = await ServiceOrderService.create(store.id, user.id, {
      clientId: client.id,
      priority: 'NORMAL',
      reportedIssue: 'Issue',
      warrantyDays: 90,
      serviceItems: [
        { name: 'Item 1', price: 10000, costPrice: 5000, productId: product1.id, quantity: 1 }
      ]
    } as any);

    // Atualizar para P2
    await ServiceOrderService.update(store.id, os.id, user.id, {
      serviceItems: [
        { name: 'Item 1 Updated', price: 10000, costPrice: 5000, productId: product2.id, quantity: 1 }
      ]
    } as any);

    const p1 = await testPrisma.product.findUnique({ where: { id: product1.id } });
    const p2 = await testPrisma.product.findUnique({ where: { id: product2.id } });

    expect(p1?.stock).toBe(10); // P1 restaurado
    expect(p2?.stock).toBe(9);  // P2 usado
  });

  it('Scenario 4: Changing item quantity', async () => {
    const store = await createTestStore();
    const email = randomEmail();

    const user = await testPrisma.user.create({
      data: {
        email,
        name: 'Tecnico',
        passwordHash: 'hash',
        role: 'TECHNICIAN',
        storeId: store.id,
        isActive: true
      }
    });

    const client = await testPrisma.client.create({
      data: { storeId: store.id, name: 'Client Stock 4' }
    });

    const product = await testPrisma.product.create({
      data: {
        storeId: store.id,
        name: 'Screen Multi',
        salePrice: 100000,
        costPrice: 50000,
        stock: 10,
        category: 'Parts'
      }
    });

    // Criar Financial Period aberto
    await testPrisma.financialPeriod.create({
      data: { storeId: store.id, month: 4, year: 2026, status: 'OPEN' }
    });

    // Criar OS com quantidade 1
    const os = await ServiceOrderService.create(store.id, user.id, {
      clientId: client.id,
      priority: 'NORMAL',
      reportedIssue: 'Issue',
      warrantyDays: 90,
      serviceItems: [
        { name: 'Item 1', price: 10000, costPrice: 5000, productId: product.id, quantity: 1 }
      ]
    } as any);

    let p = await testPrisma.product.findUnique({ where: { id: product.id } });
    expect(p?.stock).toBe(9);

    // Atualizar para quantidade 3
    await ServiceOrderService.update(store.id, os.id, user.id, {
      serviceItems: [
        { name: 'Item 1', price: 10000, costPrice: 5000, productId: product.id, quantity: 3 }
      ]
    } as any);

    p = await testPrisma.product.findUnique({ where: { id: product.id } });
    expect(p?.stock).toBe(7); // 10 - 3 = 7
  });

  it('Scenario 5: Cancelling OS should rollback stock', async () => {
    const store = await createTestStore();
    const email = randomEmail();

    const user = await testPrisma.user.create({
      data: {
        email,
        name: 'Tecnico',
        passwordHash: 'hash',
        role: 'TECHNICIAN',
        storeId: store.id,
        isActive: true
      }
    });

    const client = await testPrisma.client.create({
      data: { storeId: store.id, name: 'Client Stock 5' }
    });

    const product = await testPrisma.product.create({
      data: {
        storeId: store.id,
        name: 'Screen Cancel',
        salePrice: 100000,
        costPrice: 50000,
        stock: 10,
        category: 'Parts'
      }
    });

    // Criar Financial Period aberto
    await testPrisma.financialPeriod.create({
      data: { storeId: store.id, month: 4, year: 2026, status: 'OPEN' }
    });

    // Criar OS
    const os = await ServiceOrderService.create(store.id, user.id, {
      clientId: client.id,
      priority: 'NORMAL',
      reportedIssue: 'Issue',
      warrantyDays: 90,
      serviceItems: [
        { name: 'Item 1', price: 10000, costPrice: 5000, productId: product.id, quantity: 1 }
      ]
    } as any);

    let p = await testPrisma.product.findUnique({ where: { id: product.id } });
    expect(p?.stock).toBe(9);

    // Cancelar OS
    await ServiceOrderService.updateStatus(store.id, os.id, user.id, {
      status: 'CANCELLED',
      notes: 'Test cancel'
    });

    p = await testPrisma.product.findUnique({ where: { id: product.id } });
    expect(p?.stock).toBe(10); // Restaurado após cancelamento
  });
});

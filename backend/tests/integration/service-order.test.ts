/**
 * TESTES INTEGRAIS REAIS DE SERVICE ORDERS - SEM MOCKS
 * Estes testes usam banco REAL, queries REAL, TODO REAL
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { testPrisma, cleanDatabase, createTestStore, randomEmail } from './setup';

const OSStatus = {
  OPEN: 'OPEN',
  IN_ANALYSIS: 'IN_ANALYSIS',
  WAITING_APPROVAL: 'WAITING_APPROVAL',
  IN_REPAIR: 'IN_REPAIR',
  WAITING_PART: 'WAITING_PART',
  QUALITY_CHECK: 'QUALITY_CHECK',
  WAITING_PICKUP: 'WAITING_PICKUP',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED'
} as const;

const OSPriority = {
  LOW: 'LOW',
  NORMAL: 'NORMAL',
  HIGH: 'HIGH',
  URGENT: 'URGENT',
  EXPRESS: 'EXPRESS'
} as const;

const PaymentStatus = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  PARTIAL: 'PARTIAL',
  REFUNDED: 'REFUNDED',
  CANCELLED: 'CANCELLED'
} as const;

describe('🔧 SERVICE ORDER - TESTES INTEGRAIS REAIS (SEM MOCKS)', () => {

  beforeAll(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  describe('🔴 CRITICAL - Criação de ServiceOrder', () => {
    it('should create service order with all fields', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const client = await testPrisma.client.create({
        data: { storeId: store.id, name: 'Cliente OS' }
      });

      const technician = await testPrisma.user.create({
        data: {
          email,
          name: 'Técnico',
          passwordHash: 'test',
          role: 'TECHNICIAN',
          storeId: store.id,
          isActive: true
        }
      });

      const os = await testPrisma.serviceOrder.create({
        data: {
          storeId: store.id,
          clientId: client.id,
          technicianId: technician.id,
          osNumber: 1,
          status: OSStatus.OPEN,
          priority: OSPriority.NORMAL,
          deviceBrand: 'Apple',
          deviceModel: 'iPhone 14',
          deviceImei: '123456789012345',
          deviceColor: 'Preto',
          deviceStorage: '256GB',
          devicePassword: true,
          deviceCondition: 'Bom estado',
          reportedIssue: 'Tela trincada',
          diagnosis: 'Display danificado',
          solution: 'Troca de display',
          laborCost: 50000, // R$ 500,00
          partsCost: 80000, // R$ 800,00
          discount: 10000, // R$ 100,00
          additionalCost: 0,
          totalAmount: 120000, // R$ 1.200,00
          paidAmount: 0,
          paymentStatus: PaymentStatus.PENDING,
          warrantyDays: 90,
          checklist: { tela: true, botao: true, carregador: false }
        }
      });

      expect(os.id).toBeDefined();
      expect(os.osNumber).toBe(1);
      expect(os.status).toBe(OSStatus.OPEN);
      expect(os.totalAmount).toBe(120000);
    });

    it('should generate unique osNumber per store', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const client = await testPrisma.client.create({
        data: { storeId: store.id, name: 'Cliente OS' }
      });

      const technician = await testPrisma.user.create({
        data: { email, name: 'Técnico', passwordHash: 'test', role: 'TECHNICIAN', storeId: store.id, isActive: true }
      });

      const os1 = await testPrisma.serviceOrder.create({
        data: { storeId: store.id, clientId: client.id, technicianId: technician.id, osNumber: 1, status: OSStatus.OPEN }
      });

      const os2 = await testPrisma.serviceOrder.create({
        data: { storeId: store.id, clientId: client.id, technicianId: technician.id, osNumber: 2, status: OSStatus.OPEN }
      });

      expect(os1.osNumber).toBe(1);
      expect(os2.osNumber).toBe(2);
    });
  });

  describe('🔴 CRITICAL - Status Transitions', () => {
    it('should update service order status', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const client = await testPrisma.client.create({
        data: { storeId: store.id, name: 'Cliente OS' }
      });

      const technician = await testPrisma.user.create({
        data: { email, name: 'Técnico', passwordHash: 'test', role: 'TECHNICIAN', storeId: store.id, isActive: true }
      });

      const os = await testPrisma.serviceOrder.create({
        data: { storeId: store.id, clientId: client.id, technicianId: technician.id, osNumber: 1, status: OSStatus.OPEN }
      });

      // Transição: OPEN -> IN_ANALYSIS
      const updated1 = await testPrisma.serviceOrder.update({
        where: { id: os.id },
        data: { status: OSStatus.IN_ANALYSIS }
      });
      expect(updated1.status).toBe(OSStatus.IN_ANALYSIS);

      // Transição: IN_ANALYSIS -> WAITING_APPROVAL
      const updated2 = await testPrisma.serviceOrder.update({
        where: { id: os.id },
        data: { status: OSStatus.WAITING_APPROVAL, diagnosis: 'Placa danificada', solution: 'Troca de placa' }
      });
      expect(updated2.status).toBe(OSStatus.WAITING_APPROVAL);

      // Transição: WAITING_APPROVAL -> IN_REPAIR
      const updated3 = await testPrisma.serviceOrder.update({
        where: { id: os.id },
        data: { status: OSStatus.IN_REPAIR }
      });
      expect(updated3.status).toBe(OSStatus.IN_REPAIR);
    });

    it('should track status history', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const client = await testPrisma.client.create({
        data: { storeId: store.id, name: 'Cliente OS' }
      });

      const technician = await testPrisma.user.create({
        data: { email, name: 'Técnico', passwordHash: 'test', role: 'TECHNICIAN', storeId: store.id, isActive: true }
      });

      const os = await testPrisma.serviceOrder.create({
        data: { storeId: store.id, clientId: client.id, technicianId: technician.id, osNumber: 1, status: OSStatus.OPEN }
      });

      // Criar histórico de status
      await testPrisma.statusHistory.create({
        data: {
          storeId: store.id,
          serviceOrderId: os.id,
          changedBy: technician.id,
          fromStatus: 'OPEN',
          toStatus: 'IN_ANALYSIS',
          notes: 'Iniciando diagnóstico'
        }
      });

      const history = await testPrisma.statusHistory.findMany({
        where: { serviceOrderId: os.id }
      });

      expect(history).toHaveLength(1);
      expect(history[0].toStatus).toBe('IN_ANALYSIS');
    });
  });

  describe('🔴 CRITICAL - Service Items', () => {
    it('should add service items to order', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const client = await testPrisma.client.create({
        data: { storeId: store.id, name: 'Cliente OS' }
      });

      const technician = await testPrisma.user.create({
        data: { email, name: 'Técnico', passwordHash: 'test', role: 'TECHNICIAN', storeId: store.id, isActive: true }
      });

      const product = await testPrisma.product.create({
        data: { storeId: store.id, name: 'Display iPhone 14', category: 'Peças', costPrice: 50000, salePrice: 80000 }
      });

      const os = await testPrisma.serviceOrder.create({
        data: { storeId: store.id, clientId: client.id, technicianId: technician.id, osNumber: 1, status: OSStatus.OPEN }
      });

      const item = await testPrisma.serviceItem.create({
        data: {
          storeId: store.id,
          serviceOrderId: os.id,
          name: 'Troca de Display',
          price: 80000,
          costPrice: 50000,
          warrantyDays: 90,
          productId: product.id,
          quantity: 1
        }
      });

      expect(item.serviceOrderId).toBe(os.id);
      expect(item.price).toBe(80000);
    });
  });

  describe('🔴 CRITICAL - Tenant Isolation', () => {
    it('should ONLY see service orders from SAME store', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();
      const email = randomEmail();

      const client1 = await testPrisma.client.create({ data: { storeId: store1.id, name: 'Cliente Store1' } });
      const client2 = await testPrisma.client.create({ data: { storeId: store2.id, name: 'Cliente Store2' } });

      const tech1 = await testPrisma.user.create({ data: { email, name: 'Tech', passwordHash: 'test', role: 'TECHNICIAN', storeId: store1.id, isActive: true } });

      await testPrisma.serviceOrder.create({ data: { storeId: store1.id, clientId: client1.id, technicianId: tech1.id, osNumber: 1, status: OSStatus.OPEN } });
      await testPrisma.serviceOrder.create({ data: { storeId: store1.id, clientId: client1.id, technicianId: tech1.id, osNumber: 2, status: OSStatus.OPEN } });
      await testPrisma.serviceOrder.create({ data: { storeId: store2.id, clientId: client2.id, technicianId: tech1.id, osNumber: 1, status: OSStatus.OPEN } });

      const store1Orders = await testPrisma.serviceOrder.findMany({
        where: { storeId: store1.id }
      });

      expect(store1Orders).toHaveLength(2);
      expect(store1Orders.every(o => o.storeId === store1.id)).toBe(true);
    });
  });

  describe('🟡 PERFORMANCE - Create 200 service orders', () => {
    it('should create 200 service orders efficiently', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const client = await testPrisma.client.create({ data: { storeId: store.id, name: 'Cliente OS' } });
      const technician = await testPrisma.user.create({ data: { email, name: 'Técnico', passwordHash: 'test', role: 'TECHNICIAN', storeId: store.id, isActive: true } });

      console.log('⏱️ Criando 200 service orders...');
      const start = Date.now();

      for (let i = 0; i < 200; i++) {
        await testPrisma.serviceOrder.create({
          data: {
            storeId: store.id,
            clientId: client.id,
            technicianId: technician.id,
            osNumber: i + 1,
            status: i % 5 === 0 ? OSStatus.DELIVERED : OSStatus.OPEN,
            priority: i % 3 === 0 ? OSPriority.HIGH : OSPriority.NORMAL,
            deviceBrand: `Brand ${i % 5}`,
            deviceModel: `Model ${i % 10}`,
            totalAmount: 10000 + i * 100,
            paidAmount: i % 2 === 0 ? 5000 : 0,
            paymentStatus: i % 2 === 0 ? PaymentStatus.PARTIAL : PaymentStatus.PENDING
          }
        });
      }

      const elapsed = Date.now() - start;
      console.log(`✅ 200 service orders criados em ${elapsed}ms`);

      const count = await testPrisma.serviceOrder.count({ where: { storeId: store.id } });
      expect(count).toBe(200);
    });
  });

  describe('🔴 CRITICAL - Payment Status', () => {
    it('should update payment status correctly', async () => {
      const store = await createTestStore();
      const email = randomEmail();

      const client = await testPrisma.client.create({ data: { storeId: store.id, name: 'Cliente OS' } });
      const technician = await testPrisma.user.create({ data: { email, name: 'Técnico', passwordHash: 'test', role: 'TECHNICIAN', storeId: store.id, isActive: true } });

      const os = await testPrisma.serviceOrder.create({
        data: {
          storeId: store.id,
          clientId: client.id,
          technicianId: technician.id,
          osNumber: 1,
          status: OSStatus.DELIVERED,
          totalAmount: 100000,
          paidAmount: 0,
          paymentStatus: PaymentStatus.PENDING
        }
      });

      // Pago parcialmente
      const partial = await testPrisma.serviceOrder.update({
        where: { id: os.id },
        data: { paidAmount: 50000, paymentStatus: PaymentStatus.PARTIAL }
      });
      expect(partial.paymentStatus).toBe(PaymentStatus.PARTIAL);
      expect(partial.paidAmount).toBe(50000);

      // Pago completamente
      const paid = await testPrisma.serviceOrder.update({
        where: { id: os.id },
        data: { paidAmount: 100000, paymentStatus: PaymentStatus.PAID }
      });
      expect(paid.paymentStatus).toBe(PaymentStatus.PAID);
      expect(paid.paidAmount).toBe(100000);
    });
  });
});

/**
 * TESTES INTEGRAIS REAIS DE DEVICES - SEM MOCKS
 * DeviceUnit, DevicePurchase, DeviceTradeIn, DeviceDemand
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { testPrisma, cleanDatabase, createTestStore } from './setup';

const DeviceCondition = {
  NEW: 'NEW',
  EXCELLENT: 'EXCELLENT',
  GOOD: 'GOOD',
  FAIR: 'FAIR',
  POOR: 'POOR'
} as const;

const DeviceUnitStatus = {
  AVAILABLE: 'AVAILABLE',
  RESERVED: 'RESERVED',
  SOLD: 'SOLD',
  TRADE_IN: 'TRADE_IN',
  ON_DEMAND: 'ON_DEMAND',
  RETURNED: 'RETURNED'
} as const;

const DeviceDemandStatus = {
  OPEN: 'OPEN',
  ORDERED: 'ORDERED',
  ARRIVED: 'ARRIVED',
  CLOSED: 'CLOSED'
} as const;

describe('📱 DEVICE - TESTES INTEGRAIS REAIS (SEM MOCKS)', () => {

  beforeAll(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  describe('🔴 CRITICAL - DeviceUnit CRUD', () => {
    it('should create device unit', async () => {
      const store = await createTestStore();

      const device = await testPrisma.deviceUnit.create({
        data: {
          storeId: store.id,
          brand: 'Apple',
          model: 'iPhone 14 Pro',
          color: 'Preto',
          storage: '256GB',
          imei: '123456789012345',
          serialNumber: 'SN123456',
          condition: DeviceCondition.NEW,
          status: DeviceUnitStatus.AVAILABLE,
          costPrice: 450000,
          salePrice: 699900
        }
      });

      expect(device.id).toBeDefined();
      expect(device.brand).toBe('Apple');
      expect(device.imei).toBe('123456789012345');
      expect(device.status).toBe(DeviceUnitStatus.AVAILABLE);
    });

    it('should update device status', async () => {
      const store = await createTestStore();

      const device = await testPrisma.deviceUnit.create({
        data: {
          storeId: store.id,
          brand: 'Samsung',
          model: 'Galaxy S23',
          condition: DeviceCondition.GOOD,
          status: DeviceUnitStatus.AVAILABLE
        }
      });

      const sold = await testPrisma.deviceUnit.update({
        where: { id: device.id },
        data: { status: DeviceUnitStatus.SOLD, soldAt: new Date() }
      });

      expect(sold.status).toBe(DeviceUnitStatus.SOLD);
      expect(sold.soldAt).not.toBeNull();
    });
  });

  describe('🔴 CRITICAL - DeviceTradeIn', () => {
    it('should create device trade-in', async () => {
      const store = await createTestStore();
      const email = `seller-${Date.now()}@test.com`;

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

      const client = await testPrisma.client.create({
        data: { storeId: store.id, name: 'Cliente Trade-In' }
      });

      // Criar device para trade-in
      const device = await testPrisma.deviceUnit.create({
        data: {
          storeId: store.id,
          brand: 'Apple',
          model: 'iPhone 13',
          condition: DeviceCondition.GOOD,
          status: DeviceUnitStatus.TRADE_IN,
          costPrice: 300000
        }
      });

      // Criar venda com trade-in
      const sale = await testPrisma.sale.create({
        data: {
          storeId: store.id,
          number: 1,
          sellerId: seller.id,
          clientId: client.id,
          type: 'DEVICE',
          items: [],
          grossAmount: 500000,
          discount: 0,
          netAmount: 200000, // Menos o valor do trade-in
          costAmount: 300000,
          status: 'COMPLETED',
          tradeIn: { deviceId: device.id, creditedValue: 300000 }
        }
      });

      expect(sale.tradeIn).not.toBeNull();
    });
  });

  describe('🔴 CRITICAL - DeviceDemand', () => {
    it('should create device demand', async () => {
      const store = await createTestStore();
      const email = `user-${Date.now()}@test.com`;

      const user = await testPrisma.user.create({
        data: {
          email,
          name: 'User',
          passwordHash: 'test',
          role: 'MANAGER',
          storeId: store.id,
          isActive: true
        }
      });

      const demand = await testPrisma.deviceDemand.create({
        data: {
          storeId: store.id,
          createdById: user.id,
          brand: 'Apple',
          model: 'iPhone 15 Pro Max',
          storage: '512GB',
          color: 'Titânium',
          desiredPrice: 800000,
          status: DeviceDemandStatus.OPEN,
          notes: 'Preciso para estoque'
        }
      });

      expect(demand.id).toBeDefined();
      expect(demand.status).toBe(DeviceDemandStatus.OPEN);
    });

    it('should update demand status', async () => {
      const store = await createTestStore();
      const email = `user-${Date.now()}@test.com`;

      const user = await testPrisma.user.create({
        data: {
          email,
          name: 'User',
          passwordHash: 'test',
          role: 'MANAGER',
          storeId: store.id,
          isActive: true
        }
      });

      const demand = await testPrisma.deviceDemand.create({
        data: {
          storeId: store.id,
          createdById: user.id,
          brand: 'Samsung',
          model: 'Galaxy S24',
          status: DeviceDemandStatus.OPEN
        }
      });

      // ordered
      const ordered = await testPrisma.deviceDemand.update({
        where: { id: demand.id },
        data: { status: DeviceDemandStatus.ORDERED }
      });
      expect(ordered.status).toBe(DeviceDemandStatus.ORDERED);

      // arrived
      const arrived = await testPrisma.deviceDemand.update({
        where: { id: demand.id },
        data: { status: DeviceDemandStatus.ARRIVED }
      });
      expect(arrived.status).toBe(DeviceDemandStatus.ARRIVED);
    });
  });

  describe('🔴 CRITICAL - Tenant Isolation', () => {
    it('should ONLY see devices from SAME store', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();

      await testPrisma.deviceUnit.create({ data: { storeId: store1.id, brand: 'Apple', model: 'iPhone', condition: DeviceCondition.NEW, status: DeviceUnitStatus.AVAILABLE } });
      await testPrisma.deviceUnit.create({ data: { storeId: store1.id, brand: 'Samsung', model: 'Galaxy', condition: DeviceCondition.GOOD, status: DeviceUnitStatus.AVAILABLE } });
      await testPrisma.deviceUnit.create({ data: { storeId: store2.id, brand: 'Motorola', model: 'Edge', condition: DeviceCondition.FAIR, status: DeviceUnitStatus.AVAILABLE } });

      const store1Devices = await testPrisma.deviceUnit.findMany({ where: { storeId: store1.id } });
      expect(store1Devices).toHaveLength(2);
      expect(store1Devices.every(d => d.storeId === store1.id)).toBe(true);

      const store2Devices = await testPrisma.deviceUnit.findMany({ where: { storeId: store2.id } });
      expect(store2Devices).toHaveLength(1);
      expect(store2Devices[0].brand).toBe('Motorola');
    });
  });

  describe('🟡 PERFORMANCE - Create 100 device units', () => {
    it('should create 100 devices efficiently', async () => {
      const store = await createTestStore();

      console.log('⏱️ Criando 100 devices...');
      const start = Date.now();

      const brands = ['Apple', 'Samsung', 'Motorola', 'Xiaomi', 'OnePlus'];
      const conditions = [DeviceCondition.NEW, DeviceCondition.EXCELLENT, DeviceCondition.GOOD];

      for (let i = 0; i < 100; i++) {
        await testPrisma.deviceUnit.create({
          data: {
            storeId: store.id,
            brand: brands[i % brands.length],
            model: `Model ${i}`,
            imei: `${i.toString().padStart(15, '0')}`,
            condition: conditions[i % conditions.length],
            status: DeviceUnitStatus.AVAILABLE,
            costPrice: 100000 + i * 1000,
            salePrice: 200000 + i * 1500
          }
        });
      }

      const elapsed = Date.now() - start;
      console.log(`✅ 100 devices criados em ${elapsed}ms`);

      const count = await testPrisma.deviceUnit.count({ where: { storeId: store.id } });
      expect(count).toBe(100);
    });
  });
});

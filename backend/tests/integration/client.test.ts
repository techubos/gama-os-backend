/**
 * TESTES INTEGRAIS REAIS DE CLIENT - SEM MOCKS
 * Estes testes usam banco REAL, queries REAL, TODO REAL
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { testPrisma, cleanDatabase, createTestStore, randomEmail, randomPhone } from './setup';

// Helpers para gerar dados aleatórios
function randomCPF() {
  const n = Array(11).fill(0).map(() => Math.floor(Math.random() * 10)).join('');
  return n;
}

function randomCNPJ() {
  const n = Array(14).fill(0).map(() => Math.floor(Math.random() * 10)).join('');
  return n;
}

function randomName() {
  const names = ['João Silva', 'Maria Santos', 'Pedro Oliveira', 'Ana Costa', 'Carlos Souza',
                 'Lucia Ferreira', 'Francisco Lima', 'Paula Rodrigues', 'Marcos Alves', 'Julia Pereira'];
  return names[Math.floor(Math.random() * names.length)];
}

describe('👹 CLIENT - TESTES INTEGRAIS REAIS (SEM MOCKS)', () => {

  beforeAll(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await testPrisma.$disconnect();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  describe('🔴 CRITICAL - Criação de Client', () => {
    it('should create client with all fields', async () => {
      const store = await createTestStore();

      const client = await testPrisma.client.create({
        data: {
          storeId: store.id,
          name: randomName(),
          email: randomEmail(),
          phone: randomPhone(),
          phone2: randomPhone(),
          cpfCnpj: randomCPF(),
          birthDate: new Date('1990-05-15'),
          zipCode: '01001000',
          street: 'Rua Augusta',
          number: '1500',
          complement: 'Apto 301',
          neighborhood: 'Consolação',
          city: 'São Paulo',
          state: 'SP',
          notes: 'Cliente VIP',
          source: 'google',
          isActive: true
        }
      });

      expect(client.id).toBeDefined();
      expect(client.name).toBeDefined();
      expect(client.storeId).toBe(store.id);
      expect(client.healthScore).toBe(0);
      expect(client.healthStatus).toBe('new');
    });

    it('should create client with minimal data', async () => {
      const store = await createTestStore();

      const client = await testPrisma.client.create({
        data: {
          storeId: store.id,
          name: 'Cliente Minimal'
        }
      });

      expect(client.id).toBeDefined();
      expect(client.name).toBe('Cliente Minimal');
      expect(client.email).toBeNull();
      expect(client.isActive).toBe(true);
    });

    it('should store birthDate correctly', async () => {
      const store = await createTestStore();
      const birthDate = new Date('1985-12-25');

      const client = await testPrisma.client.create({
        data: {
          storeId: store.id,
          name: 'Aniversariante',
          birthDate
        }
      });

      const found = await testPrisma.client.findUnique({ where: { id: client.id } });
      expect(found?.birthDate?.toISOString().split('T')[0]).toBe('1985-12-25');
    });
  });

  describe('🔴 CRITICAL - Tenant Isolation', () => {
    it('should ONLY see clients from SAME store', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();

      // Criar clientes em cada store
      await testPrisma.client.create({ data: { storeId: store1.id, name: 'Store1 Client 1' } });
      await testPrisma.client.create({ data: { storeId: store1.id, name: 'Store1 Client 2' } });
      await testPrisma.client.create({ data: { storeId: store2.id, name: 'Store2 Client 1' } });

      const store1Clients = await testPrisma.client.findMany({
        where: { storeId: store1.id, isActive: true }
      });

      expect(store1Clients).toHaveLength(2);
      expect(store1Clients.every(c => c.storeId === store1.id)).toBe(true);

      const store2Clients = await testPrisma.client.findMany({
        where: { storeId: store2.id, isActive: true }
      });

      expect(store2Clients).toHaveLength(1);
      expect(store2Clients[0].name).toBe('Store2 Client 1');
    });

    it('should NOT allow access to client from different store', async () => {
      const store1 = await createTestStore();
      const store2 = await createTestStore();

      const client = await testPrisma.client.create({
        data: { storeId: store2.id, name: 'Store2 Client' }
      });

      // Tentar achar com storeId errado
      const found = await testPrisma.client.findFirst({
        where: { id: client.id, storeId: store1.id }
      });

      expect(found).toBeNull();
    });
  });

  describe('🔴 CRITICAL - Client Interactions', () => {
    it('should create interaction linked to client and user', async () => {
      const store = await createTestStore();
      const passwordHash = 'test-hash';
      const email = randomEmail();

      const user = await testPrisma.user.create({
        data: {
          email,
          name: 'Usuario Teste',
          passwordHash,
          role: 'SELLER',
          storeId: store.id,
          isActive: true
        }
      });

      const client = await testPrisma.client.create({
        data: {
          storeId: store.id,
          name: 'Cliente com Interação'
        }
      });

      const interaction = await testPrisma.clientInteraction.create({
        data: {
          storeId: store.id,
          clientId: client.id,
          userId: user.id,
          type: 'NOTE',
          content: 'Cliente interessado em produto X'
        }
      });

      expect(interaction.clientId).toBe(client.id);
      expect(interaction.userId).toBe(user.id);
      expect(interaction.type).toBe('NOTE');
    });

    it('should get all interactions for a client', async () => {
      const store = await createTestStore();
      const passwordHash = 'test-hash';
      const email = randomEmail();

      const user = await testPrisma.user.create({
        data: {
          email,
          name: 'Usuario Teste',
          passwordHash,
          role: 'SELLER',
          storeId: store.id,
          isActive: true
        }
      });

      const client = await testPrisma.client.create({
        data: { storeId: store.id, name: 'Cliente Interações' }
      });

      // Criar múltiplas interações
      await testPrisma.clientInteraction.createMany({
        data: [
          { storeId: store.id, clientId: client.id, userId: user.id, type: 'NOTE', content: 'Nota 1' },
          { storeId: store.id, clientId: client.id, userId: user.id, type: 'CALL', content: 'Ligação 1' },
          { storeId: store.id, clientId: client.id, userId: user.id, type: 'WHATSAPP', content: 'WhatsApp 1' },
        ]
      });

      const interactions = await testPrisma.clientInteraction.findMany({
        where: { clientId: client.id }
      });

      expect(interactions).toHaveLength(3);
    });
  });

  describe('🟡 PERFORMANCE - Create 500 clients sequentially', () => {
    it('should create 500 clients efficiently', async () => {
      const store = await createTestStore();

      console.log('⏱️ Criando 500 clients...');
      const start = Date.now();

      for (let i = 0; i < 500; i++) {
        await testPrisma.client.create({
          data: {
            storeId: store.id,
            name: `Client ${i.toString().padStart(4, '0')}`,
            email: `client_${i}_${Date.now()}@teste.com`,
            phone: randomPhone(),
            cpfCnpj: randomCPF(),
            isActive: i % 10 !== 0
          }
        });
      }

      const elapsed = Date.now() - start;
      console.log(`✅ 500 clients criados em ${elapsed}ms`);

      const count = await testPrisma.client.count({
        where: { storeId: store.id }
      });
      expect(count).toBe(500);
    });
  });

  describe('🟡 PERFORMANCE - Search with 10.000+ clients', () => {
    it('should search efficiently through large client base', async () => {
      const store = await createTestStore();

      console.log('⏱️ Inserindo 10.000 clientes para teste de busca...');

      // Bulk insert
      const clients = Array(10000).fill(null).map((_, i) => ({
        storeId: store.id,
        name: `Client Search ${i.toString().padStart(5, '0')}`,
        email: `search_${i}_${Date.now()}@teste.com`,
        phone: randomPhone(),
        cpfCnpj: randomCPF(),
        isActive: i % 10 !== 0,
        source: i % 3 === 0 ? 'google' : i % 3 === 1 ? 'instagram' : 'indication'
      }));

      await testPrisma.client.createMany({ data: clients });

      console.log('   ✅ 10.000 clientes inseridos');

      // Teste de busca
      const startFind = Date.now();

      const results = await testPrisma.client.findMany({
        where: {
          storeId: store.id,
          isActive: true,
          source: 'google'
        },
        orderBy: { name: 'asc' },
        take: 100
      });

      const findTime = Date.now() - startFind;

      console.log(`   📊 Busca retornou ${results.length} resultados em ${findTime}ms`);

      expect(results.length).toBeLessThanOrEqual(100);
      results.forEach(c => {
        expect(c.storeId).toBe(store.id);
        expect(c.isActive).toBe(true);
        expect(c.source).toBe('google');
      });
    });
  });

  describe('🔴 CRITICAL - Health Score Updates', () => {
    it('should update client health score', async () => {
      const store = await createTestStore();

      const client = await testPrisma.client.create({
        data: {
          storeId: store.id,
          name: 'Cliente Health',
          healthScore: 50,
          healthStatus: 'healthy'
        }
      });

      const updated = await testPrisma.client.update({
        where: { id: client.id },
        data: {
          healthScore: 85,
          healthStatus: 'healthy',
          lastActivityAt: new Date()
        }
      });

      expect(updated.healthScore).toBe(85);
      expect(updated.healthStatus).toBe('healthy');
      expect(updated.lastActivityAt).not.toBeNull();
    });
  });
});

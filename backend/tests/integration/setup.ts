/**
 * Setup de testes INTEGRAIS REAIS - SEM MOCKS NENHUM
 * Banco PostgreSQL REAL do Docker
 */
import { PrismaClient, Prisma, UserRole } from '@prisma/client';

// Database URL - usa banco de teste separado
const TEST_DATABASE_URL = process.env.DATABASE_URL || 'postgresql://gamaos:gamaos_dev_2026@localhost:5433/gamaos_test';

export const testPrisma = new PrismaClient({
  datasources: {
    db: {
      url: TEST_DATABASE_URL
    }
  },
  log: ['error', 'warn'],
});

// LIMPEZA TOTAL - remove tudo usando TRUNCATE CASCADE
export async function cleanDatabase() {
  try {
    // Desabilita foreign keys temporariamente
    await testPrisma.$executeRawUnsafe('SET session_replication_role = replica');

    // TRUNCATE todas as tabelas (mais simples e seguro)
    await testPrisma.$executeRawUnsafe(`
      DO $$
      DECLARE
        r RECORD;
      BEGIN
        FOR r IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
          EXECUTE 'TRUNCATE TABLE "' || r.tablename || '" CASCADE';
        END LOOP;
      END;
      $$;
    `);

    // Reabilita foreign keys
    await testPrisma.$executeRawUnsafe('SET session_replication_role = origin');
  } catch (error) {
    console.error('Erro ao limpar banco:', error);
    // Tenta reabilitar keys em caso de erro
    try {
      await testPrisma.$executeRawUnsafe('SET session_replication_role = origin');
    } catch (e) {
      // ignora
    }
  }
}

// Cleanup após cada teste
export async function tearDown() {
  await cleanDatabase();
}

// Gerador de dados aleatórios para stress testing
export function randomEmail() {
  return `test_${Date.now()}_${Math.random().toString(36).slice(2)}@realmail.com`;
}

export function randomSlug() {
  return `loja-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function randomCPF() {
  const n = Array(11).fill(0).map(() => Math.floor(Math.random() * 10)).join('');
  return n;
}

export function randomPhone() {
  return `119${Math.floor(Math.random() * 100000000).toString().padStart(8, '0')}`;
}

// Contexto de store para multi-tenancy
export interface TestStore {
  id: string;
  name: string;
  slug: string;
  cnpj: string | null;
}

export async function createTestStore(): Promise<TestStore> {
  const slug = randomSlug();
  const store = await testPrisma.store.create({
    data: {
      name: `Loja Test ${Date.now()}`,
      slug,
      cnpj: randomCPF(),
      phone: randomPhone(),
      address: {
        street: 'Rua Teste',
        number: '123',
        neighborhood: 'Bairro Teste',
        city: 'São Paulo',
        state: 'SP',
        zipCode: '01001000'
      }
    }
  });
  return store;
}

// Contexto de usuário
export interface TestUser {
  id: string;
  email: string;
  password: string;
  storeId: string;
}

export async function createTestUser(storeId: string, role: UserRole = 'OWNER'): Promise<TestUser> {
  const email = randomEmail();
  const password = 'Teste123!';

  const user = await testPrisma.user.create({
    data: {
      email,
      name: `User Test ${Date.now()}`,
      passwordHash: password,
      role,
      storeId,
      isActive: true
    }
  });

  return {
    id: user.id,
    email,
    password,
    storeId
  };
}

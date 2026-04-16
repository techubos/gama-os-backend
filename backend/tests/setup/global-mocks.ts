/**
 * Shared mock factories for unit tests.
 * Use these to create consistent, complete mocks across all test files.
 */
import { vi } from 'vitest';

// ─── Crypto ───────────────────────────────────────────────────────────────────

export function createMockCrypto() {
  return {
    randomBytes: vi.fn((size: number) => Buffer.alloc(size, 'mock')),
    createHash: vi.fn((algorithm: string) => ({
      update: vi.fn(() => ({
        digest: vi.fn(() => 'mocked-hash'),
      })),
    })),
    createHmac: vi.fn((algorithm: string, key: string) => ({
      update: vi.fn(() => ({
        digest: vi.fn(() => 'mocked-hmac'),
      })),
    })),
  };
}

// ─── JWT ─────────────────────────────────────────────────────────────────────

export function createMockJwt() {
  return {
    sign: vi.fn(() => 'mocked-jwt-token'),
    verify: vi.fn(() => ({
      sub: 'user-1',
      storeId: 'store-1',
      role: 'ADMIN',
      permissions: ['*'],
      jti: 'jti-1',
    })),
  };
}

// ─── UUID ─────────────────────────────────────────────────────────────────────

export function createMockUuid() {
  return {
    v4: vi.fn(() => 'mocked-uuid-v4'),
    validate: vi.fn(() => true),
  };
}

// ─── Bcrypt ───────────────────────────────────────────────────────────────────

export function createMockBcrypt() {
  return {
    hash: vi.fn(() => Promise.resolve('mocked-bcrypt-hash')),
    compare: vi.fn(() => Promise.resolve(true)),
  };
}

// ─── Redis (ioredis-mock) ────────────────────────────────────────────────────

export function createMockRedis() {
  const store = new Map<string, string>();

  const mockRedis = {
    get: vi.fn((key: string) => Promise.resolve(store.get(key) || null)),
    set: vi.fn((key: string, value: string, ...args: any[]) => {
      store.set(key, value);
      return Promise.resolve('OK');
    }),
    setex: vi.fn((key: string, ttl: number, value: string) => {
      store.set(key, value);
      return Promise.resolve('OK');
    }),
    del: vi.fn((key: string) => {
      store.delete(key);
      return Promise.resolve(1);
    }),
    exists: vi.fn((key: string) => Promise.resolve(store.has(key) ? 1 : 0)),
    keys: vi.fn((pattern: string) => {
      const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
      return Promise.resolve([...store.keys()].filter(k => regex.test(k)));
    }),
    expire: vi.fn(() => Promise.resolve(1)),
    ttl: vi.fn(() => Promise.resolve(-1)),
    ping: vi.fn(() => Promise.resolve('PONG')),
    duplicate: vi.fn(() => Promise.resolve(mockRedis)),
    disconnect: vi.fn(() => Promise.resolve(undefined)),
    on: vi.fn(),
  };

  return mockRedis;
}

// ─── Complete Prisma Mock ─────────────────────────────────────────────────────

export function createMockPrisma(models?: {
  excludeModels?: string[];
  customReturns?: Record<string, any>;
}) {
  const {
    excludeModels = [],
    customReturns = {},
  } = models || {};

  const allModels = [
    'user', 'store', 'client', 'clientInteraction',
    'serviceOrder', 'statusHistory', 'oSPhoto', 'serviceItem', 'payment',
    'sale', 'cashRegister', 'cashMovement', 'product', 'stockMovement',
    'cardMachine', 'bankAccount', 'costCenter', 'transactionCategory',
    'financialTransaction', 'financialPeriod', 'commissionRule', 'commission',
    'commissionAdjustment', 'deviceUnit', 'devicePurchase', 'deviceTradeIn',
    'deviceDemand', 'quote', 'quoteScenario', 'quoteItem', 'warranty',
    'warrantyClaim', 'goal', 'team', 'teamMember', 'savedReport',
    'reportAlert', 'scheduledReport', 'suggestion', 'suggestionVote',
    'suggestionComment', 'auditLog', 'securityEvent', 'notificationLog',
    'consentLog', 'refreshToken', 'passwordResetToken', 'printConfig',
    'oSSequence', 'saleSequence', 'taskSequence', 'quoteSequence',
  ];

  const modelDefaults: Record<string, any> = {
    findMany: vi.fn(() => Promise.resolve([])),
    findFirst: vi.fn(() => Promise.resolve(null)),
    findUnique: vi.fn(() => Promise.resolve(null)),
    create: vi.fn(({ data }) => Promise.resolve({ id: 'mock-id', ...data })),
    update: vi.fn(({ data }) => Promise.resolve({ id: 'mock-id', ...data })),
    delete: vi.fn(() => Promise.resolve({ id: 'mock-id' })),
    deleteMany: vi.fn(() => Promise.resolve({ count: 0 })),
    updateMany: vi.fn(() => Promise.resolve({ count: 0 })),
    count: vi.fn(() => Promise.resolve(0)),
    upsert: vi.fn(({ create: c }) => Promise.resolve({ id: 'mock-id', ...c })),
    aggregate: vi.fn(() => Promise.resolve({ _count: 0, _sum: {}, _avg: {}, _min: {}, _max: {} })),
    groupBy: vi.fn(() => Promise.resolve([])),
  };

  const prismaMock: any = {
    $connect: vi.fn(() => Promise.resolve(undefined)),
    $disconnect: vi.fn(() => Promise.resolve(undefined)),
    $transaction: vi.fn((cb: (tx: any) => Promise<any>) => cb(prismaMock)),
    $queryRaw: vi.fn(() => Promise.resolve([])),
    $executeRaw: vi.fn(() => Promise.resolve(0)),
    $queryRawUnsafe: vi.fn(() => Promise.resolve([])),
    $executeRawUnsafe: vi.fn(() => Promise.resolve(0)),
  };

  for (const modelName of allModels) {
    if (excludeModels.includes(modelName)) continue;

    if (customReturns[modelName]) {
      prismaMock[modelName] = customReturns[modelName];
    } else {
      prismaMock[modelName] = { ...modelDefaults };
    }
  }

  return prismaMock;
}

// ─── Cache Service Mock ───────────────────────────────────────────────────────

export function createMockCacheService() {
  const cache = new Map<string, any>();

  return {
    buildCacheKey: vi.fn((...args: any[]) => args.join(':')),
    getCache: vi.fn((key: string) => Promise.resolve(cache.get(key) || null)),
    setCache: vi.fn((key: string, value: any, ttl?: number) => {
      cache.set(key, value);
      return Promise.resolve(undefined);
    }),
    invalidateCache: vi.fn((key: string) => {
      cache.delete(key);
      return Promise.resolve(undefined);
    }),
    invalidatePattern: vi.fn((pattern: string) => {
      const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
      for (const key of cache.keys()) {
        if (regex.test(key)) cache.delete(key);
      }
      return Promise.resolve(undefined);
    }),
  };
}

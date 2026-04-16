/**
 * Vitest Global Setup
 * Executed once before all tests.
 *
 * Provides comprehensive global mocks for commonly-used Node.js modules.
 * Individual test files can override these with their own vi.mock() calls.
 */
import { beforeAll, afterAll, vi } from 'vitest';

// ─── Global Crypto Mock ───────────────────────────────────────────────────────
// Mock TODOS os métodos de crypto usados no codebase
vi.mock('crypto', () => ({
  default: {
    randomBytes: vi.fn((size: number) => Buffer.alloc(size, 'x')),
    createHash: vi.fn(() => ({
      update: vi.fn(() => ({
        digest: vi.fn(() => Buffer.from('mocked-hash')),
      })),
    })),
    createHmac: vi.fn(() => ({
      update: vi.fn(() => ({
        digest: vi.fn(() => Buffer.from('mocked-hmac')),
      })),
    })),
    timingSafeEqual: vi.fn((a: Buffer, b: Buffer) => a.equals(b)),
  },
  randomBytes: vi.fn((size: number) => Buffer.alloc(size, 'x')),
  createHash: vi.fn(() => ({
    update: vi.fn(() => ({
      digest: vi.fn(() => Buffer.from('mocked-hash')),
    })),
  })),
  createHmac: vi.fn(() => ({
    update: vi.fn(() => ({
      digest: vi.fn(() => Buffer.from('mocked-hmac')),
    })),
  })),
  timingSafeEqual: vi.fn((a: Buffer, b: Buffer) => a.equals(b)),
  randomUUID: vi.fn(() => 'mocked-uuid-v4'),
}));

// ─── Global UUID Mock ─────────────────────────────────────────────────────────
vi.mock('uuid', () => ({
  v4: vi.fn(() => 'mocked-uuid-v4'),
  validate: vi.fn(() => true),
  version: vi.fn(() => 4),
  NIL: '00000000-0000-0000-0000-000000000000',
}));

// ─── Global Redis Mock ────────────────────────────────────────────────────────
const redisStore = new Map<string, string>();

const mockRedis = {
  get: vi.fn((key: string) => Promise.resolve(redisStore.get(key) ?? null)),
  set: vi.fn((key: string, value: string, ..._args: any[]) => {
    redisStore.set(key, value);
    return Promise.resolve('OK');
  }),
  setex: vi.fn((key: string, _ttl: number, value: string) => {
    redisStore.set(key, value);
    return Promise.resolve('OK');
  }),
  del: vi.fn((key: string) => {
    redisStore.delete(key);
    return Promise.resolve(1);
  }),
  exists: vi.fn((key: string) => Promise.resolve(redisStore.has(key) ? 1 : 0)),
  keys: vi.fn((pattern: string) => {
    const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    return Promise.resolve([...redisStore.keys()].filter(k => regex.test(k)));
  }),
  expire: vi.fn(() => Promise.resolve(1)),
  pexpire: vi.fn(() => Promise.resolve(1)),
  ttl: vi.fn(() => Promise.resolve(-1)),
  ping: vi.fn(() => Promise.resolve('PONG')),
  duplicate: vi.fn(() => Promise.resolve(mockRedis)),
  disconnect: vi.fn(() => Promise.resolve(undefined)),
  reconnect: vi.fn(() => Promise.resolve(undefined)),
  on: vi.fn((_event: string, _cb: Function) => mockRedis),
  off: vi.fn(),
  subscribe: vi.fn(),
  publish: vi.fn(() => Promise.resolve(0)),
};

vi.mock('../../src/config/redis.js', () => ({
  redis: mockRedis,
  default: mockRedis,
}));

// ─── Global Process Mock ─────────────────────────────────────────────────────
vi.stubGlobal('process', {
  ...process,
  env: {
    ...process.env,
    NODE_ENV: 'test',
    JWT_SECRET: 'test-secret',
    JWT_REFRESH_SECRET: 'test-refresh-secret',
    DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
    REDIS_URL: 'redis://localhost:6379',
  },
});

// ─── Console Mock (reduce noise in tests) ─────────────────────────────────────
// Suppress expected error logs during tests
vi.spyOn(console, 'error').mockImplementation((...args) => {
  // Allow real errors to pass through in verbose mode
  if (process.env.VITEST_VERBOSE === '1') {
    console.log('[error]', ...args);
  }
});

// Global teardown
afterAll(async () => {
  redisStore.clear();
});

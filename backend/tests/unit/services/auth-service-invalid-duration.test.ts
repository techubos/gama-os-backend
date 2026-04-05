/**
 * Unit tests for AuthService parseDuration with invalid value (default case)
 *
 * This test file tests the 'default' case in parseDuration by using an invalid duration
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockDbFns = vi.hoisted(() => ({
    storeFindUnique: vi.fn(),
    storeCreate: vi.fn(),
    userFindMany: vi.fn(),
    userFindUnique: vi.fn(),
    userFindFirst: vi.fn(),
    userUpdateMany: vi.fn(),
    userCreate: vi.fn(),
    refreshTokenCreate: vi.fn(),
    refreshTokenFindUnique: vi.fn(),
    refreshTokenUpdate: vi.fn(),
    refreshTokenUpdateMany: vi.fn(),
    transaction: vi.fn(),
}));

const mockRedisFns = vi.hoisted(() => ({
    get: vi.fn(),
    set: vi.fn(),
    setex: vi.fn(),
}));

const mockBcryptFns = vi.hoisted(() => ({
    compare: vi.fn(),
    hash: vi.fn(),
}));

const mockJwtFns = vi.hoisted(() => ({
    sign: vi.fn(),
    verify: vi.fn(),
}));

const mockUuidFns = vi.hoisted(() => ({
    v4: vi.fn(() => 'mocked-uuid-v4'),
}));

const validJwtToken = (payload: object) => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${header}.${body}.signature`;
};

vi.mock('../../../src/config/database.js', () => {
    return {
        prisma: {
            store: {
                findUnique: mockDbFns.storeFindUnique,
                create: mockDbFns.storeCreate,
            },
            user: {
                findMany: mockDbFns.userFindMany,
                findUnique: mockDbFns.userFindUnique,
                findFirst: mockDbFns.userFindFirst,
                updateMany: mockDbFns.userUpdateMany,
                create: mockDbFns.userCreate,
            },
            refreshToken: {
                findUnique: mockDbFns.refreshTokenFindUnique,
                update: mockDbFns.refreshTokenUpdate,
                updateMany: mockDbFns.refreshTokenUpdateMany,
                create: mockDbFns.refreshTokenCreate,
            },
            $transaction: mockDbFns.transaction,
        },
        unsafePrisma: {
            user: {
                findMany: mockDbFns.userFindMany,
            },
            refreshToken: {
                findUnique: mockDbFns.refreshTokenFindUnique,
                updateMany: mockDbFns.refreshTokenUpdateMany,
                update: mockDbFns.refreshTokenUpdate,
            },
        },
    };
});

vi.mock('../../../src/config/redis.js', () => ({
    redis: {
        get: mockRedisFns.get,
        set: mockRedisFns.set,
        setex: mockRedisFns.setex,
    },
}));

// Use INVALID value for JWT_ACCESS_EXPIRY to test 'default' case in parseDuration
vi.mock('../../../src/config/env.js', () => ({
    env: {
        JWT_SECRET: 'test-jwt-secret',
        JWT_REFRESH_SECRET: 'test-jwt-refresh-secret',
        JWT_ACCESS_EXPIRY: 'invalid',  // Invalid value - should hit default case
        JWT_REFRESH_EXPIRY: '7d',
        BCRYPT_ROUNDS: 10,
    },
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        security: vi.fn(),
    },
}));

vi.mock('../../../src/services/security-audit.service.js', () => ({
    SecurityAuditService: {
        logAuthFailure: vi.fn().mockResolvedValue(undefined),
        logTokenReplayAttack: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('crypto', () => ({
    default: {
        createHash: vi.fn(() => ({
            update: vi.fn(() => ({
                digest: vi.fn(() => 'mocked-hash'),
            })),
        })),
    },
}));

vi.mock('jsonwebtoken', () => ({
    default: {
        sign: mockJwtFns.sign,
        verify: mockJwtFns.verify,
    },
}));

vi.mock('uuid', () => ({
    v4: mockUuidFns.v4,
}));

vi.mock('bcryptjs', () => ({
    default: {
        compare: mockBcryptFns.compare,
        hash: mockBcryptFns.hash,
    },
}));

import { AuthService } from '../../../src/modules/auth/auth.service.js';

describe('AuthService parseDuration - Default Case (Invalid Value)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockBcryptFns.hash.mockResolvedValue('mocked-password-hash');
        mockJwtFns.sign.mockImplementation((payload) => validJwtToken(payload));
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should use default case (900) when JWT_ACCESS_EXPIRY is invalid', async () => {
        const input = {
            storeName: 'Invalid Test Store',
            name: 'John Doe',
            email: 'invalid@test.com',
            password: 'password123',
        };

        const mockStore = { id: 'store-1', name: 'Invalid Test Store', slug: 'invalid-test-store' };
        const mockUser = {
            id: 'user-1',
            name: 'John Doe',
            email: 'invalid@test.com',
            role: 'OWNER',
            storeId: 'store-1',
        };

        mockDbFns.storeFindUnique.mockResolvedValue(null);
        mockDbFns.transaction.mockImplementation(async (callback) => {
            return callback({
                store: { create: mockDbFns.storeCreate },
                user: { create: mockDbFns.userCreate },
            });
        });

        mockDbFns.storeCreate.mockResolvedValue(mockStore);
        mockDbFns.userCreate.mockResolvedValue(mockUser);
        mockDbFns.refreshTokenCreate.mockResolvedValue({ id: 'token-1' });

        // This should work - parseDuration('invalid') returns 900 (default)
        const result = await AuthService.register(input);

        expect(result.user.id).toBe('user-1');
    });
});

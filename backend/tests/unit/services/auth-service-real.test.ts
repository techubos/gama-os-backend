/**
 * Unit tests for AuthService - tests the REAL service with mocked dependencies
 *
 * Note: refresh() method uses dynamic imports which are harder to mock.
 * It's covered by integration tests instead.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Use vi.hoisted to ensure mocks are created before hoisting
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

// JWT tokens must be in format: header.payload.signature (three parts)
const validJwtToken = (payload: object) => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${header}.${body}.signature`;
};

// Mock all dependencies BEFORE importing the service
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

// Default env
vi.mock('../../../src/config/env.js', () => ({
    env: {
        JWT_SECRET: 'test-jwt-secret',
        JWT_REFRESH_SECRET: 'test-jwt-refresh-secret',
        JWT_ACCESS_EXPIRY: '15m',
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

// Import after mocks are set up
import { AuthService } from '../../../src/modules/auth/auth.service.js';
import { UnauthorizedError, ConflictError, NotFoundError } from '../../../src/utils/errors.js';

describe('AuthService - Real Service Tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockBcryptFns.hash.mockResolvedValue('mocked-password-hash');
        // Default JWT sign to return valid tokens
        mockJwtFns.sign.mockImplementation((payload) => validJwtToken(payload));
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('register', () => {
        it('should register a new store and user', async () => {
            const input = {
                storeName: 'Test Store',
                name: 'John Doe',
                email: 'john@test.com',
                password: 'password123',
                cnpj: '12345678000199',
                phone: '11999999999',
            };

            const mockStore = { id: 'store-1', name: 'Test Store', slug: 'test-store' };
            const mockUser = {
                id: 'user-1',
                name: 'John Doe',
                email: 'john@test.com',
                role: 'OWNER',
                storeId: 'store-1',
            };

            mockDbFns.storeFindUnique.mockResolvedValue(null);

            // Mock $transaction to execute the callback with mock tx
            mockDbFns.transaction.mockImplementation(async (callback) => {
                return callback({
                    store: { create: mockDbFns.storeCreate },
                    user: { create: mockDbFns.userCreate },
                });
            });

            mockDbFns.storeCreate.mockResolvedValue(mockStore);
            mockDbFns.userCreate.mockResolvedValue(mockUser);
            mockDbFns.refreshTokenCreate.mockResolvedValue({ id: 'token-1' });

            const result = await AuthService.register(input);

            expect(result.user.id).toBe('user-1');
            expect(result.store.slug).toBe('test-store');
            expect(mockDbFns.storeCreate).toHaveBeenCalled();
            expect(mockDbFns.userCreate).toHaveBeenCalled();
        });

        it('should throw ConflictError if store slug already exists', async () => {
            const input = {
                storeName: 'Existing Store',
                name: 'John Doe',
                email: 'john@test.com',
                password: 'password123',
            };

            mockDbFns.storeFindUnique.mockResolvedValue({ id: 'existing-store' });

            await expect(AuthService.register(input)).rejects.toThrow(ConflictError);
        });

        it('should generate correct slug from store name', async () => {
            const input = {
                storeName: 'Minha Loja Teste',
                name: 'John Doe',
                email: 'john@test.com',
                password: 'password123',
            };

            const mockStore = { id: 'store-1', name: 'Minha Loja Teste', slug: 'minha-loja-teste' };
            const mockUser = {
                id: 'user-1',
                name: 'John Doe',
                email: 'john@test.com',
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

            await AuthService.register(input);

            // Verify slug generation: toLowerCase, remove accents, replace spaces with hyphens
            expect(mockDbFns.storeCreate).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        slug: 'minha-loja-teste',
                    }),
                })
            );
        });

        it('should create user with OWNER role and all permissions', async () => {
            const input = {
                storeName: 'Owner Test',
                name: 'Owner',
                email: 'owner@test.com',
                password: 'password123',
            };

            const mockStore = { id: 'store-1', name: 'Owner Test', slug: 'owner-test' };
            const mockUser = {
                id: 'user-1',
                name: 'Owner',
                email: 'owner@test.com',
                role: 'OWNER',
                permissions: ['*'],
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

            await AuthService.register(input);

            // Verify user is created with OWNER role
            expect(mockDbFns.userCreate).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        role: 'OWNER',
                        permissions: expect.any(Array),
                    }),
                })
            );
        });
    });

    describe('login', () => {
        const loginInput = {
            email: 'admin@test.com',
            password: 'admin123',
            storeSlug: 'teststore',
        };

        it('should login successfully with valid credentials', async () => {
            const mockUser = {
                id: 'user-1',
                email: 'admin@test.com',
                passwordHash: 'hashed-password',
                role: 'OWNER',
                permissions: ['*'],
                isActive: true,
                storeId: 'store-1',
                store: {
                    id: 'store-1',
                    name: 'Test Store',
                    slug: 'teststore',
                    isActive: true,
                },
            };

            mockDbFns.userFindMany.mockResolvedValue([mockUser]);
            mockDbFns.userUpdateMany.mockResolvedValue({ count: 1 });
            mockDbFns.refreshTokenCreate.mockResolvedValue({ id: 'token-1' });

            mockBcryptFns.compare.mockResolvedValue(true);

            const result = await AuthService.login(loginInput);

            expect(result.user.id).toBe('user-1');
            expect(result.user.role).toBe('OWNER');
        });

        it('should throw UnauthorizedError for invalid email', async () => {
            mockDbFns.userFindMany.mockResolvedValue([]);

            await expect(AuthService.login(loginInput)).rejects.toThrow(UnauthorizedError);
        });

        it('should throw UnauthorizedError for invalid password', async () => {
            const mockUser = {
                id: 'user-1',
                email: 'admin@test.com',
                passwordHash: 'hashed-password',
                role: 'OWNER',
                permissions: ['*'],
                isActive: true,
                storeId: 'store-1',
                store: {
                    id: 'store-1',
                    name: 'Test Store',
                    slug: 'teststore',
                    isActive: true,
                },
            };

            mockDbFns.userFindMany.mockResolvedValue([mockUser]);
            mockBcryptFns.compare.mockResolvedValue(false);

            await expect(AuthService.login(loginInput)).rejects.toThrow(UnauthorizedError);
        });

        it('should throw MULTIPLE_STORES error when email exists in multiple stores without slug', async () => {
            const mockUsers = [
                { id: 'user-1', email: 'admin@test.com', passwordHash: 'hash1', store: { slug: 'store1' } },
                { id: 'user-2', email: 'admin@test.com', passwordHash: 'hash2', store: { slug: 'store2' } },
            ];

            mockDbFns.userFindMany.mockResolvedValue(mockUsers);

            const inputWithoutSlug = { email: 'admin@test.com', password: 'pass' };
            await expect(AuthService.login(inputWithoutSlug)).rejects.toThrow('MULTIPLE_STORES');
        });

        it('should throw UnauthorizedError when account is disabled', async () => {
            const mockUser = {
                id: 'user-1',
                email: 'admin@test.com',
                passwordHash: 'hashed-password',
                role: 'OWNER',
                permissions: ['*'],
                isActive: false,
                storeId: 'store-1',
                store: { id: 'store-1', name: 'Test', slug: 'teststore', isActive: true },
            };

            mockDbFns.userFindMany.mockResolvedValue([mockUser]);
            mockBcryptFns.compare.mockResolvedValue(true);

            await expect(AuthService.login(loginInput)).rejects.toThrow(UnauthorizedError);
        });

        it('should throw UnauthorizedError when store is disabled', async () => {
            const mockUser = {
                id: 'user-1',
                email: 'admin@test.com',
                passwordHash: 'hashed-password',
                role: 'OWNER',
                permissions: ['*'],
                isActive: true,
                storeId: 'store-1',
                store: { id: 'store-1', name: 'Test', slug: 'teststore', isActive: false },
            };

            mockDbFns.userFindMany.mockResolvedValue([mockUser]);
            mockBcryptFns.compare.mockResolvedValue(true);

            await expect(AuthService.login(loginInput)).rejects.toThrow(UnauthorizedError);
        });

        it('should throw UnauthorizedError for unknown role', async () => {
            const mockUser = {
                id: 'user-1',
                email: 'admin@test.com',
                passwordHash: 'hashed-password',
                role: 'UNKNOWN_ROLE',
                permissions: ['*'],
                isActive: true,
                storeId: 'store-1',
                store: { id: 'store-1', name: 'Test', slug: 'teststore', isActive: true },
            };

            mockDbFns.userFindMany.mockResolvedValue([mockUser]);
            mockDbFns.userUpdateMany.mockResolvedValue({ count: 1 });
            mockBcryptFns.compare.mockResolvedValue(true);

            await expect(AuthService.login(loginInput)).rejects.toThrow(UnauthorizedError);
        });

        it('should normalize email to lowercase before lookup', async () => {
            const mockUser = {
                id: 'user-1',
                email: 'admin@test.com',
                passwordHash: 'hashed-password',
                role: 'OWNER',
                permissions: ['*'],
                isActive: true,
                storeId: 'store-1',
                store: { id: 'store-1', name: 'Test', slug: 'teststore', isActive: true },
            };

            mockDbFns.userFindMany.mockResolvedValue([mockUser]);
            mockDbFns.userUpdateMany.mockResolvedValue({ count: 1 });
            mockDbFns.refreshTokenCreate.mockResolvedValue({ id: 'token-1' });
            mockBcryptFns.compare.mockResolvedValue(true);

            const inputWithUppercase = {
                email: 'ADMIN@TEST.COM',
                password: 'admin123',
                storeSlug: 'teststore',
            };

            await AuthService.login(inputWithUppercase);

            // The email should be normalized to lowercase in the query
            expect(mockDbFns.userFindMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        email: 'admin@test.com',
                    }),
                })
            );
        });

        it('should update lastLoginAt on successful login', async () => {
            const mockUser = {
                id: 'user-1',
                email: 'admin@test.com',
                passwordHash: 'hashed-password',
                role: 'OWNER',
                permissions: ['*'],
                isActive: true,
                storeId: 'store-1',
                store: { id: 'store-1', name: 'Test', slug: 'teststore', isActive: true },
            };

            mockDbFns.userFindMany.mockResolvedValue([mockUser]);
            mockDbFns.userUpdateMany.mockResolvedValue({ count: 1 });
            mockDbFns.refreshTokenCreate.mockResolvedValue({ id: 'token-1' });
            mockBcryptFns.compare.mockResolvedValue(true);

            await AuthService.login(loginInput);

            expect(mockDbFns.userUpdateMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: 'user-1', storeId: 'store-1' },
                    data: expect.objectContaining({
                        lastLoginAt: expect.any(Date),
                    }),
                })
            );
        });

        it('should reject when single user but storeSlug provided does not match', async () => {
            const mockUser = {
                id: 'user-1',
                email: 'admin@test.com',
                passwordHash: 'hashed-password',
                role: 'OWNER',
                permissions: ['*'],
                isActive: true,
                storeId: 'store-1',
                store: { id: 'store-1', name: 'Test', slug: 'mystore' },
            };

            mockDbFns.userFindMany.mockResolvedValue([mockUser]);

            // User exists in store 'mystore' but client provides 'wrongstore'
            const inputWithWrongSlug = {
                email: 'admin@test.com',
                password: 'admin123',
                storeSlug: 'wrongstore',
            };

            await expect(AuthService.login(inputWithWrongSlug)).rejects.toThrow(UnauthorizedError);
        });

        it('should find user by slug when multi-store and slug provided', async () => {
            const mockUsers = [
                { id: 'user-1', email: 'admin@test.com', passwordHash: 'hash1', role: 'OWNER', permissions: ['*'], isActive: true, storeId: 'store-1', store: { slug: 'store1', isActive: true } },
                { id: 'user-2', email: 'admin@test.com', passwordHash: 'hash2', role: 'OWNER', permissions: ['*'], isActive: true, storeId: 'store-2', store: { slug: 'store2', isActive: true } },
            ];

            mockDbFns.userFindMany.mockResolvedValue(mockUsers);
            mockDbFns.userUpdateMany.mockResolvedValue({ count: 1 });
            mockDbFns.refreshTokenCreate.mockResolvedValue({ id: 'token-1' });
            mockBcryptFns.compare.mockResolvedValue(true);

            // Find user in store2 specifically
            const inputWithSlug = {
                email: 'admin@test.com',
                password: 'admin123',
                storeSlug: 'store2',
            };

            const result = await AuthService.login(inputWithSlug);

            expect(result.user.id).toBe('user-2');
        });

        it('should reject when multi-store and slug provided does not match any', async () => {
            const mockUsers = [
                { id: 'user-1', email: 'admin@test.com', passwordHash: 'hash1', store: { slug: 'store1' } },
                { id: 'user-2', email: 'admin@test.com', passwordHash: 'hash2', store: { slug: 'store2' } },
            ];

            mockDbFns.userFindMany.mockResolvedValue(mockUsers);

            // User exists but not in 'nonexistent' store
            const inputWithWrongSlug = {
                email: 'admin@test.com',
                password: 'admin123',
                storeSlug: 'nonexistent',
            };

            await expect(AuthService.login(inputWithWrongSlug)).rejects.toThrow(UnauthorizedError);
        });
    });

    describe('logout', () => {
        it('should revoke access token and refresh token', async () => {
            mockRedisFns.setex.mockResolvedValue('OK');
            mockDbFns.refreshTokenUpdateMany.mockResolvedValue({ count: 1 });

            await AuthService.logout('user-1', 'store-1', 'access-jti', 'refresh-token');

            expect(mockRedisFns.setex).toHaveBeenCalledWith('revoked:access-jti', 900, '1');
            expect(mockDbFns.refreshTokenUpdateMany).toHaveBeenCalled(); // refresh token revocation
        });

        it('should only revoke access token if no refresh token provided', async () => {
            mockRedisFns.setex.mockResolvedValue('OK');

            await AuthService.logout('user-1', 'store-1', 'access-jti');

            expect(mockRedisFns.setex).toHaveBeenCalledWith('revoked:access-jti', 900, '1');
        });
    });

    describe('me', () => {
        it('should return user data with store info', async () => {
            const mockUser = {
                id: 'user-1',
                name: 'John Doe',
                email: 'john@test.com',
                role: 'OWNER',
                permissions: ['*'],
                lastLoginAt: new Date(),
                createdAt: new Date(),
                store: {
                    id: 'store-1',
                    name: 'Test Store',
                    slug: 'teststore',
                    plan: 'PRO',
                },
            };

            mockDbFns.userFindFirst.mockResolvedValue(mockUser);

            const result = await AuthService.me('user-1', 'store-1');

            expect(result.id).toBe('user-1');
            expect(result.store.slug).toBe('teststore');
            expect(result.store.plan).toBe('PRO');
        });

        it('should throw NotFoundError if user not found', async () => {
            mockDbFns.userFindFirst.mockResolvedValue(null);

            await expect(AuthService.me('user-1', 'store-1')).rejects.toThrow(NotFoundError);
        });

        it('should query user with correct tenant isolation', async () => {
            mockDbFns.userFindFirst.mockResolvedValue({
                id: 'user-1',
                name: 'John',
                email: 'j@test.com',
                role: 'OWNER',
                permissions: ['*'],
                lastLoginAt: new Date(),
                createdAt: new Date(),
                store: { id: 'store-1', name: 'Test', slug: 'test', plan: 'PRO' },
            });

            await AuthService.me('user-1', 'store-1');

            expect(mockDbFns.userFindFirst).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: 'user-1', storeId: 'store-1' },
                })
            );
        });
    });

    describe('generateTokens (indirect via register)', () => {
        it('should create refresh token in database with correct fields', async () => {
            const input = {
                storeName: 'Token Test Store',
                name: 'John Doe',
                email: 'john@test.com',
                password: 'password123',
            };

            const mockStore = { id: 'store-1', name: 'Token Test Store', slug: 'token-test-store' };
            const mockUser = {
                id: 'user-1',
                name: 'John Doe',
                email: 'john@test.com',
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

            await AuthService.register(input);

            // Verify refresh token was created with correct data
            expect(mockDbFns.refreshTokenCreate).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        storeId: 'store-1',
                        userId: 'user-1',
                        tokenHash: expect.any(String),
                        expiresAt: expect.any(Date),
                    }),
                })
            );
        });
    });

    describe('refresh', () => {
        // Helper to create a valid JWT-like token for testing
        const createTestToken = (payload: object) => {
            const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
            const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
            return `${header}.${body}.signature`;
        };

        it('should refresh tokens successfully', async () => {
            const mockPayload = {
                sub: 'user-1',
                storeId: 'store-1',
                jti: 'refresh-jti-123',
            };
            const refreshToken = createTestToken(mockPayload);

            const mockUser = {
                id: 'user-1',
                name: 'John Doe',
                email: 'john@test.com',
                role: 'OWNER',
                permissions: ['*'],
                isActive: true,
                storeId: 'store-1',
                store: {
                    id: 'store-1',
                    name: 'Test Store',
                    slug: 'teststore',
                    isActive: true,
                },
            };

            const mockStoredToken = {
                id: 'token-1',
                tokenHash: 'mocked-hash',
                isRevoked: false,
            };

            // Mock redis for grace window (no cached response)
            mockRedisFns.get
                .mockResolvedValueOnce(null) // grace check - no cached response
                .mockResolvedValueOnce(null); // lock acquisition - not acquired

            // Mock redis set for lock
            mockRedisFns.set.mockResolvedValue('OK');
            mockRedisFns.setex.mockResolvedValue('OK');

            // Mock JWT verify
            mockJwtFns.verify.mockReturnValue(mockPayload);

            // Mock unsafePrisma.refreshToken.findUnique
            mockDbFns.refreshTokenFindUnique.mockResolvedValue(mockStoredToken);

            // Mock unsafePrisma.refreshToken.update
            mockDbFns.refreshTokenUpdate.mockResolvedValue({ id: 'token-1' });

            // Mock prisma.user.findUnique
            mockDbFns.userFindUnique.mockResolvedValue(mockUser);

            // Mock prisma.refreshToken.create
            mockDbFns.refreshTokenCreate.mockResolvedValue({ id: 'new-token' });

            const result = await AuthService.refresh(refreshToken);

            expect(result.user.id).toBe('user-1');
            expect(result.tokens.accessToken).toBeDefined();
            expect(result.tokens.refreshToken).toBeDefined();
        });

        it('should throw UnauthorizedError for invalid refresh token', async () => {
            const invalidToken = 'invalid-token';

            // Mock redis - no grace window
            mockRedisFns.get.mockResolvedValue(null);
            mockRedisFns.set.mockResolvedValue('OK');

            // Mock JWT verify to throw
            mockJwtFns.verify.mockImplementation(() => {
                throw new Error('Invalid token');
            });

            await expect(AuthService.refresh(invalidToken)).rejects.toThrow();
        });

        it('should throw UnauthorizedError for revoked token', async () => {
            const mockPayload = {
                sub: 'user-1',
                storeId: 'store-1',
                jti: 'refresh-jti-123',
            };
            const revokedToken = createTestToken(mockPayload);

            // Mock redis - no grace window
            mockRedisFns.get.mockResolvedValue(null);
            mockRedisFns.set.mockResolvedValue('OK');

            // Mock JWT verify
            mockJwtFns.verify.mockReturnValue(mockPayload);

            // Mock unsafePrisma.refreshToken.findUnique - token is revoked
            mockDbFns.refreshTokenFindUnique.mockResolvedValue({
                id: 'token-1',
                tokenHash: 'mocked-hash',
                isRevoked: true,
            });

            await expect(AuthService.refresh(revokedToken)).rejects.toThrow();
        });

        it('should throw UnauthorizedError when user is disabled', async () => {
            const mockPayload = {
                sub: 'user-1',
                storeId: 'store-1',
                jti: 'refresh-jti-123',
            };
            const refreshToken = createTestToken(mockPayload);

            const mockStoredToken = {
                id: 'token-1',
                tokenHash: 'mocked-hash',
                isRevoked: false,
            };

            const mockUser = {
                id: 'user-1',
                name: 'John Doe',
                email: 'john@test.com',
                role: 'OWNER',
                permissions: ['*'],
                isActive: false, // User disabled
                storeId: 'store-1',
                store: {
                    id: 'store-1',
                    name: 'Test Store',
                    slug: 'teststore',
                    isActive: true,
                },
            };

            // Mock redis - no grace window
            mockRedisFns.get.mockResolvedValue(null);
            mockRedisFns.set.mockResolvedValue('OK');

            // Mock JWT verify
            mockJwtFns.verify.mockReturnValue(mockPayload);

            // Mock unsafePrisma.refreshToken.findUnique
            mockDbFns.refreshTokenFindUnique.mockResolvedValue(mockStoredToken);

            // Mock unsafePrisma.refreshToken.update
            mockDbFns.refreshTokenUpdate.mockResolvedValue({ id: 'token-1' });

            // Mock prisma.user.findUnique
            mockDbFns.userFindUnique.mockResolvedValue(mockUser);

            await expect(AuthService.refresh(refreshToken)).rejects.toThrow();
        });

        it('should return cached response from grace window', async () => {
            const mockPayload = {
                sub: 'user-1',
                storeId: 'store-1',
                jti: 'refresh-jti-123',
            };
            const refreshToken = createTestToken(mockPayload);

            const cachedResponse = {
                user: { id: 'user-1', name: 'John', email: 'john@test.com', role: 'OWNER' },
                store: { id: 'store-1', name: 'Test', slug: 'test' },
                tokens: { accessToken: 'cached-access', refreshToken: 'cached-refresh' },
            };

            // Mock redis - return cached grace window response
            mockRedisFns.get.mockResolvedValue(JSON.stringify(cachedResponse));

            const result = await AuthService.refresh(refreshToken);

            expect(result).toEqual(cachedResponse);
            // Should not call JWT verify when grace window has response
            expect(mockJwtFns.verify).not.toHaveBeenCalled();
        });

        it('should recover via grace window when lock is not acquired', async () => {
            const mockPayload = {
                sub: 'user-1',
                storeId: 'store-1',
                jti: 'refresh-jti-123',
            };
            const refreshToken = createTestToken(mockPayload);

            const cachedResponse = {
                user: { id: 'user-1', name: 'John', email: 'john@test.com', role: 'OWNER' },
                store: { id: 'store-1', name: 'Test', slug: 'test' },
                tokens: { accessToken: 'cached-access', refreshToken: 'cached-refresh' },
            };

            // Mock redis: grace check returns null, but lock acquisition returns null (not acquired)
            // Then retry grace returns cached response
            mockRedisFns.get
                .mockResolvedValueOnce(null) // grace check - no cached response
                .mockResolvedValueOnce(JSON.stringify(cachedResponse)); // retry grace - has cached response

            // Mock redis set for lock - return null to simulate lock not acquired
            mockRedisFns.set.mockResolvedValue(null);

            const result = await AuthService.refresh(refreshToken);

            expect(result).toEqual(cachedResponse);
            // Lock was not acquired, but grace window recovered
            expect(mockRedisFns.set).toHaveBeenCalledWith(
                expect.stringContaining('lock:refresh:'),
                'processing',
                'EX',
                5,
                'NX'
            );
        });

        it('should throw when JWT verification fails with specific error', async () => {
            const invalidToken = createTestToken({ sub: 'user-1' });

            // Mock redis - no grace window
            mockRedisFns.get.mockResolvedValue(null);
            mockRedisFns.set.mockResolvedValue('OK');

            // Mock JWT verify to throw specific error
            mockJwtFns.verify.mockImplementation(() => {
                const error = new Error('jwt expired');
                error.name = 'TokenExpiredError';
                throw error;
            });

            await expect(AuthService.refresh(invalidToken)).rejects.toThrow();
        });
    });
});

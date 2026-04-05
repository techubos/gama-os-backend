/**
 * Unit tests for AuthController
 *
 * Tests the Express controller methods by mocking dependencies
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Use vi.hoisted to ensure mocks are created before hoisting
const mockAuthService = vi.hoisted(() => ({
    register: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    me: vi.fn(),
}));

const mockAuditService = vi.hoisted(() => ({
    log: vi.fn().mockResolvedValue(undefined),
}));

const mockPrisma = vi.hoisted(() => ({
    refreshToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
}));

const mockJwtVerify = vi.hoisted(() => vi.fn());

vi.mock('../../../src/modules/auth/auth.service.js', () => ({
    AuthService: mockAuthService,
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: mockAuditService,
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/config/env.js', () => ({
    env: {
        JWT_SECRET: 'test-jwt-secret',
        JWT_REFRESH_SECRET: 'test-jwt-refresh-secret',
        JWT_ACCESS_EXPIRY: '15m',
        JWT_REFRESH_EXPIRY: '7d',
        BCRYPT_ROUNDS: 10,
        NODE_ENV: 'test',
    },
}));

vi.mock('jsonwebtoken', () => ({
    default: {
        verify: mockJwtVerify,
    },
}));

import { AuthController } from '../../../src/modules/auth/auth.controller.js';
import { Request, Response, NextFunction } from 'express';

describe('AuthController', () => {
    let mockRequest: Partial<Request>;
    let mockResponse: Partial<Response>;
    let mockNext: NextFunction;

    beforeEach(() => {
        vi.clearAllMocks();
        mockRequest = {
            body: {},
            ip: '127.0.0.1',
            cookies: {},
            get: vi.fn((header: string) => {
                if (header === 'user-agent') return 'test-agent';
                return '';
            }),
        };

        mockResponse = {
            cookie: vi.fn(),
            clearCookie: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
            setHeader: vi.fn().mockReturnThis(),
        };

        mockNext = vi.fn();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('register', () => {
        it('should register a new store and user', async () => {
            mockRequest.body = {
                storeName: 'Test Store',
                name: 'John Doe',
                email: 'john@test.com',
                password: 'password123',
            };

            mockAuthService.register.mockResolvedValue({
                user: { id: 'user-1', name: 'John Doe', email: 'john@test.com', role: 'OWNER' },
                store: { id: 'store-1', name: 'Test Store', slug: 'test-store' },
                tokens: { accessToken: 'access-token', refreshToken: 'refresh-token' },
            });

            await AuthController.register(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockAuthService.register).toHaveBeenCalledWith(mockRequest.body);
            expect(mockResponse.status).toHaveBeenCalledWith(201);
            expect(mockResponse.json).toHaveBeenCalledWith({
                success: true,
                data: expect.objectContaining({
                    user: expect.any(Object),
                    store: expect.any(Object),
                }),
            });
            expect(mockResponse.cookie).toHaveBeenCalledTimes(2); // access + refresh cookies
        });

        it('should call next on error', async () => {
            mockRequest.body = { storeName: 'Test Store' };
            const error = new Error('Registration failed');
            mockAuthService.register.mockRejectedValue(error);

            await AuthController.register(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('login', () => {
        it('should login successfully', async () => {
            mockRequest.body = {
                email: 'john@test.com',
                password: 'password123',
                storeSlug: 'test-store',
            };

            mockAuthService.login.mockResolvedValue({
                user: { id: 'user-1', name: 'John Doe', email: 'john@test.com', role: 'OWNER' },
                store: { id: 'store-1', name: 'Test Store', slug: 'test-store' },
                tokens: { accessToken: 'access-token', refreshToken: 'refresh-token' },
            });

            await AuthController.login(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockAuthService.login).toHaveBeenCalledWith({
                email: 'john@test.com',
                password: 'password123',
                storeSlug: 'test-store',
                ipAddress: '127.0.0.1',
                userAgent: 'test-agent',
            });
            expect(mockResponse.setHeader).toHaveBeenCalledWith('x-access-token', 'access-token');
            expect(mockResponse.json).toHaveBeenCalled();
        });

        it('should call next on error', async () => {
            mockRequest.body = { email: 'john@test.com', password: 'wrong' };
            const error = new Error('Login failed');
            mockAuthService.login.mockRejectedValue(error);

            await AuthController.login(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('refresh', () => {
        it('should refresh tokens successfully', async () => {
            mockRequest.cookies = { refreshToken: 'valid-refresh-token' };

            mockAuthService.refresh.mockResolvedValue({
                user: { id: 'user-1', name: 'John Doe', email: 'john@test.com', role: 'OWNER' },
                store: { id: 'store-1', name: 'Test Store', slug: 'test-store' },
                tokens: { accessToken: 'new-access-token', refreshToken: 'new-refresh-token' },
            });

            await AuthController.refresh(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockAuthService.refresh).toHaveBeenCalledWith('valid-refresh-token');
            expect(mockResponse.json).toHaveBeenCalled();
        });

        it('should return 401 when refresh token not found', async () => {
            mockRequest.cookies = {};

            await AuthController.refresh(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockAuthService.refresh).not.toHaveBeenCalled();
            expect(mockResponse.status).toHaveBeenCalledWith(401);
            expect(mockResponse.json).toHaveBeenCalledWith({
                success: false,
                error: { code: 'UNAUTHORIZED', message: 'Refresh token not found' },
            });
        });

        it('should call next on error', async () => {
            mockRequest.cookies = { refreshToken: 'invalid-token' };
            const error = new Error('Refresh failed');
            mockAuthService.refresh.mockRejectedValue(error);

            await AuthController.refresh(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('logout', () => {
        it('should logout successfully with valid access token', async () => {
            mockRequest.cookies = {
                accessToken: 'valid-access-token',
                refreshToken: 'refresh-token',
            };

            mockJwtVerify.mockReturnValue({ sub: 'user-1', jti: 'jti-1', storeId: 'store-1' });
            mockAuthService.logout.mockResolvedValue(undefined);

            await AuthController.logout(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockAuthService.logout).toHaveBeenCalledWith('user-1', 'store-1', 'jti-1', 'refresh-token');
            expect(mockResponse.clearCookie).toHaveBeenCalledTimes(2);
            expect(mockResponse.json).toHaveBeenCalledWith({
                success: true,
                data: { message: 'Logged out successfully' },
            });
        });

        it('should logout with refresh token only when access token is invalid', async () => {
            mockRequest.cookies = {
                accessToken: 'invalid-access-token',
                refreshToken: 'refresh-token',
            };

            // Mock JWT verify to throw (invalid token)
            mockJwtVerify.mockImplementation(() => {
                throw new Error('Invalid token');
            });

            await AuthController.logout(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            // Should still clear cookies even without valid access token
            expect(mockResponse.clearCookie).toHaveBeenCalledTimes(2);
            expect(mockResponse.json).toHaveBeenCalledWith({
                success: true,
                data: { message: 'Logged out successfully' },
            });
            // Should call prisma.refreshToken.updateMany when access token fails but refresh exists
            expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalled();
        });

        it('should call next on error and still clear cookies', async () => {
            mockRequest.cookies = {
                accessToken: 'valid-access-token',
                refreshToken: 'refresh-token',
            };

            mockJwtVerify.mockReturnValue({ sub: 'user-1', jti: 'jti-1', storeId: 'store-1' });
            const error = new Error('Logout failed');
            mockAuthService.logout.mockRejectedValue(error);

            await AuthController.logout(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            // Cookies should still be cleared even on error
            expect(mockResponse.clearCookie).toHaveBeenCalledTimes(2);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('me', () => {
        it('should return user data', async () => {
            const mockUser = {
                id: 'user-1',
                name: 'John Doe',
                email: 'john@test.com',
                role: 'OWNER',
            };

            mockRequest.user = { sub: 'user-1', storeId: 'store-1' };
            mockAuthService.me.mockResolvedValue(mockUser);

            await AuthController.me(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockAuthService.me).toHaveBeenCalledWith('user-1', 'store-1');
            expect(mockResponse.json).toHaveBeenCalledWith({
                success: true,
                data: mockUser,
            });
        });

        it('should call next on error', async () => {
            mockRequest.user = { sub: 'user-1', storeId: 'store-1' };
            const error = new Error('Me failed');
            mockAuthService.me.mockRejectedValue(error);

            await AuthController.me(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });
});

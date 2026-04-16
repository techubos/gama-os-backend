/**
 * Integration tests for AuthService.refresh()
 *
 * These tests use the real AuthService but with a test database and Redis.
 * Run with: npm test -- tests/integration/auth-refresh.integration.test.ts
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { redis } from '../../src/config/redis.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import crypto from 'crypto';

const db = new PrismaClient();

describe('AuthService.refresh Integration Tests', () => {
    const TEST_STORE_ID = 'cmn6k44e500001yyxbgokyt3g';
    const TEST_USER_ID = 'cmn6vl5vu00011y2ifvkjxzb1';

    let testUser: any;
    let testStore: any;

    beforeAll(async () => {
        // Get test user and store from database
        testUser = await db.user.findFirst({
            where: { id: TEST_USER_ID, storeId: TEST_STORE_ID },
            include: { store: true }
        });

        if (!testUser) {
            throw new Error(`Test user ${TEST_USER_ID} not found`);
        }
        testStore = testUser.store;
    });

    afterAll(async () => {
        await db.$disconnect();
    });

    it('should refresh tokens successfully', async () => {
        // Create a real refresh token by calling login
        const loginResult = await AuthService.login({
            email: 'admin@gamaos.com.br',
            password: 'admin123',
            storeSlug: 'gamaos',
        });

        const refreshToken = loginResult.tokens.refreshToken;
        expect(refreshToken).toBeDefined();

        // Now try to refresh
        const refreshResult = await AuthService.refresh(refreshToken);

        expect(refreshResult.accessToken).toBeDefined();
        expect(refreshResult.refreshToken).toBeDefined();
    });

    it('should reject invalid refresh token', async () => {
        await expect(
            AuthService.refresh('invalid-token')
        ).rejects.toThrow();
    });

    it('should reject revoked refresh token', async () => {
        // Create a refresh token via login
        const loginResult = await AuthService.login({
            email: 'admin@gamaos.com.br',
            password: 'admin123',
            storeSlug: 'gamaos',
        });

        const refreshToken = loginResult.tokens.refreshToken;

        // Manually delete the refresh token from Redis (simulating revocation)
        const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
        await redis.del(`refresh:${tokenHash}`);

        // Try to use revoked token
        await expect(
            AuthService.refresh(refreshToken)
        ).rejects.toThrow();
    });
});

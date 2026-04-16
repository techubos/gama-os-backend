/**
 * Auth Flow Integration Tests — GAMA OS
 *
 * 5 cenários críticos de segurança:
 * 1. Login válido → access token + refresh cookie httpOnly
 * 2. Logout revoga access token → 401
 * 3. Refresh rotation → token antigo revogado após uso
 * 4. PortalToken IDOR → cross-store access blocked
 * 5. Trial expirado → 403 TRIAL_EXPIRED
 *
 * Run: npm test -- tests/integration/auth-flow.integration.test.ts
 */
import request from 'supertest';
import crypto from 'crypto';
import { app } from '../../src/app.js';
import { PrismaClient } from '@prisma/client';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { TrialStatus } from '@prisma/client';

const db = new PrismaClient();

describe('Auth Flow Integration Tests', () => {
    const agent = request.agent(app);

    // Lojas para teste IDOR
    let storeA: { id: string; slug: string; name: string };
    let storeB: { id: string; slug: string; name: string };
    let userA: { id: string; email: string; passwordHash: string };
    let userB: { id: string; email: string; passwordHash: string };
    let clientA: { id: string; portalToken: string };
    let testPassword = 'Teste1234';

    beforeAll(async () => {
        // Setup: criar duas lojas distintas para testar isolamento
        const bcrypt = await import('bcryptjs');

        // Store A
        const slugA = `store-a-${Date.now()}`;
        storeA = await db.store.create({
            data: {
                name: `Loja A ${Date.now()}`,
                slug: slugA,
                trialStatus: TrialStatus.ACTIVE,
                trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
            },
        });
        const hashA = await bcrypt.default.hash(testPassword, 12);
        userA = await db.user.create({
            data: {
                storeId: storeA.id,
                name: 'User A',
                email: `usera_${Date.now()}@test.com`,
                passwordHash: hashA,
                role: 'OWNER',
                permissions: JSON.parse('["*"]'),
            },
        });
        clientA = await db.client.create({
            data: {
                storeId: storeA.id,
                name: 'Cliente A',
                email: `clientea_${Date.now()}@test.com`,
                portalToken: crypto.randomUUID(),
            },
        });

        // Store B
        const slugB = `store-b-${Date.now()}`;
        storeB = await db.store.create({
            data: {
                name: `Loja B ${Date.now()}`,
                slug: slugB,
                trialStatus: TrialStatus.ACTIVE,
                trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
            },
        });
        const hashB = await bcrypt.default.hash(testPassword, 12);
        userB = await db.user.create({
            data: {
                storeId: storeB.id,
                name: 'User B',
                email: `userb_${Date.now()}@test.com`,
                passwordHash: hashB,
                role: 'OWNER',
                permissions: JSON.parse('["*"]'),
            },
        });
    });

    afterAll(async () => {
        // Cleanup
        await db.client.deleteMany({ where: { id: clientA.id } }).catch(() => {});
        await db.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } }).catch(() => {});
        await db.store.deleteMany({ where: { id: { in: [storeA.id, storeB.id] } } }).catch(() => {});
        await db.$disconnect();
    });

    // ========================================
    // CENÁRIO 1: Login válido
    // ========================================
    describe('Cenário 1: Login válido', () => {
        it('POST /api/auth/login com credenciais corretas → 200, access token no body, refresh token no cookie httpOnly', async () => {
            const res = await request(app)
                .post('/api/auth/login')
                .send({
                    email: userA.email,
                    password: testPassword,
                    storeSlug: storeA.slug,
                });

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.body.items.accessToken).toBeDefined();
            expect(typeof res.body.items.accessToken).toBe('string');

            // Refresh token no cookie httpOnly
            const setCookie = res.headers['set-cookie'];
            expect(setCookie).toBeDefined();
            const refreshCookie = setCookie?.find((c: string) => c.includes('refreshToken'));
            expect(refreshCookie).toBeDefined();
            expect(refreshCookie).toContain('HttpOnly');
            expect(refreshCookie).toContain('refreshToken');

            // User e store no response
            expect(res.body.items.user).toBeDefined();
            expect(res.body.items.user.email).toBe(userA.email);
            expect(res.body.items.store).toBeDefined();
            expect(res.body.items.store.slug).toBe(storeA.slug);
        });
    });

    // ========================================
    // CENÁRIO 2: Logout revoga access token
    // ========================================
    describe('Cenário 2: Logout revoga access token', () => {
        it('Login → logout → access token anterior retorna 401', async () => {
            // Login para obter tokens
            const loginRes = await request(app)
                .post('/api/auth/login')
                .send({
                    email: userA.email,
                    password: testPassword,
                    storeSlug: storeA.slug,
                });

            expect(loginRes.status).toBe(200);
            const accessToken = loginRes.body.items.accessToken;

            // Logout com access token no Authorization header
            const logoutRes = await request(app)
                .post('/api/auth/logout')
                .set('Authorization', `Bearer ${accessToken}`);

            expect(logoutRes.status).toBe(200);
            expect(logoutRes.body.success).toBe(true);

            // Tentar usar o mesmo access token → deve retornar 401
            const meRes = await request(app)
                .get('/api/auth/me')
                .set('Authorization', `Bearer ${accessToken}`);

            expect(meRes.status).toBe(401);
        });
    });

    // ========================================
    // CENÁRIO 3: Refresh rotation
    // ========================================
    describe('Cenário 3: Refresh rotation (OWASP)', () => {
        it('POST /api/auth/refresh → token antigo retorna 401', async () => {
            // Login para obter refresh token
            const loginRes = await request(app)
                .post('/api/auth/login')
                .send({
                    email: userB.email,
                    password: testPassword,
                    storeSlug: storeB.slug,
                });

            expect(loginRes.status).toBe(200);
            const oldRefreshToken = loginRes.headers['set-cookie']
                ?.find((c: string) => c.includes('refreshToken'))
                ?.split(';')[0]
                ?.replace('refreshToken=', '')
                ?.trim();

            expect(oldRefreshToken).toBeDefined();

            // Fazer refresh → recebe novo token
            const refreshRes = await request(app)
                .post('/api/auth/refresh')
                .set('Cookie', [`refreshToken=${oldRefreshToken}`]);

            expect(refreshRes.status).toBe(200);
            expect(refreshRes.body.items.accessToken).toBeDefined();

            // Tentar usar o token ANTIGO → deve retornar 401 (já revogado)
            const reuseRes = await request(app)
                .post('/api/auth/refresh')
                .set('Cookie', [`refreshToken=${oldRefreshToken}`]);

            expect(reuseRes.status).toBe(401);
        });
    });

    // ========================================
    // CENÁRIO 4: PortalToken IDOR (cross-store)
    // ========================================
    describe('Cenário 4: PortalToken IDOR — isolamento entre lojas', () => {
        it('Token de Store A não funciona com Store B → 404', async () => {
            // Acessar portal com token da loja A mas storeSlug da loja B
            const portalRes = await request(app)
                .get(`/api/service-orders/portal/${clientA.portalToken}`)
                .query({ storeSlug: storeB.slug });

            // Deve retornar 404 (token não encontrado para store B)
            expect(portalRes.status).toBe(404);

            // Confirmar que o token VÁLIDO funciona para store A
            const validRes = await request(app)
                .get(`/api/service-orders/portal/${clientA.portalToken}`);

            expect(validRes.status).toBe(200);
            expect(validRes.body.data.client.id).toBe(clientA.id);
        });
    });

    // ========================================
    // CENÁRIO 5: Trial expirado
    // ========================================
    describe('Cenário 5: Trial expirado', () => {
        let expiredStore: { id: string; slug: string };
        let expiredUser: { email: string };

        beforeAll(async () => {
            const bcrypt = await import('bcryptjs');

            // Criar loja com trial expirado
            const slug = `expired-${Date.now()}`;
            expiredStore = await db.store.create({
                data: {
                    name: `Loja Expirada ${Date.now()}`,
                    slug,
                    trialStatus: TrialStatus.ACTIVE, // Enum diz ACTIVE mas...
                    trialEndsAt: new Date(Date.now() - 1000), // ...data já passou
                },
            });

            const hash = await bcrypt.default.hash(testPassword, 12);
            expiredUser = await db.user.create({
                data: {
                    storeId: expiredStore.id,
                    name: 'User Expirado',
                    email: `expired_${Date.now()}@test.com`,
                    passwordHash: hash,
                    role: 'OWNER',
                    permissions: JSON.parse('["*"]'),
                },
            });
        });

        afterAll(async () => {
            await db.user.deleteMany({ where: { id: expiredUser.email } }).catch(() => {});
            await db.store.deleteMany({ where: { id: expiredStore.id } }).catch(() => {});
        });

        it('Login com trial expirado (enum ACTIVE mas data passou) → 403 TRIAL_EXPIRED', async () => {
            const res = await request(app)
                .post('/api/auth/login')
                .send({
                    email: expiredUser.email,
                    password: testPassword,
                    storeSlug: expiredStore.slug,
                });

            expect(res.status).toBe(403);
            expect(res.body.error.code).toBe('TRIAL_EXPIRED');
        });

        it('Store com enum EXPIRED → 403 TRIAL_EXPIRED', async () => {
            // Criar loja com enum explicitamente EXPIRED
            const bcrypt = await import('bcryptjs');
            const slug = `enum-expired-${Date.now()}`;
            const store = await db.store.create({
                data: {
                    name: `Loja Enum Expirada ${Date.now()}`,
                    slug,
                    trialStatus: TrialStatus.EXPIRED,
                    trialEndsAt: new Date(Date.now() - 1000),
                },
            });

            const hash = await bcrypt.default.hash(testPassword, 12);
            const user = await db.user.create({
                data: {
                    storeId: store.id,
                    name: 'User Enum Expirado',
                    email: `enum-expired-${Date.now()}@test.com`,
                    passwordHash: hash,
                    role: 'OWNER',
                    permissions: JSON.parse('["*"]'),
                },
            });

            const res = await request(app)
                .post('/api/auth/login')
                .send({
                    email: user.email,
                    password: testPassword,
                    storeSlug: store.slug,
                });

            expect(res.status).toBe(403);
            expect(res.body.error.code).toBe('TRIAL_EXPIRED');

            await db.user.delete({ where: { id: user.id } }).catch(() => {});
            await db.store.delete({ where: { id: store.id } }).catch(() => {});
        });
    });
});
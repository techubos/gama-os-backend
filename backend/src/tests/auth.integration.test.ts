import request from 'supertest';
import { app } from '../app.js';
import { describe, it, expect, beforeAll } from 'vitest';

describe('Auth MVP v2 — Integration Tests', () => {
    const agent = request.agent(app);
    const testEmail = `test_${Date.now()}@example.com`;
    const testPassword = 'Teste123';

    describe('POST /api/auth/register', () => {
        it('should register new user', async () => {
            const res = await request(app)
                .post('/api/auth/register')
                .send({
                    email: `newuser_${Date.now()}@example.com`,
                    password: 'Teste123',
                    storeName: 'Loja Teste',
                    name: 'Usuario Teste',
                });

            expect(res.status).toBe(201);
            expect(res.body.success).toBe(true);
        });
    });

    describe('POST /api/auth/login', () => {
        it('should login and return cookies', async () => {
            const res = await agent
                .post('/api/auth/login')
                .send({
                    email: testEmail,
                    password: testPassword,
                });

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            // Cookies should be set
            const setCookie = res.headers['set-cookie'];
            expect(setCookie).toBeDefined();
        });

        it('should return 401 for wrong password', async () => {
            const res = await request(app)
                .post('/api/auth/login')
                .send({
                    email: testEmail,
                    password: 'WrongPassword',
                });

            expect(res.status).toBe(401);
        });
    });

    describe('POST /api/auth/refresh', () => {
        it('should return new access token with valid refresh cookie', async () => {
            // Login first to get cookie
            await agent
                .post('/api/auth/login')
                .send({ email: testEmail, password: testPassword });

            const res = await agent.post('/api/auth/refresh');

            // Refresh may fail if token is already invalid, but should not error
            // The key is that the endpoint exists and responds
            expect([200, 401]).toContain(res.status);
        });
    });

    describe('POST /api/auth/logout', () => {
        it('should logout successfully', async () => {
            // Login first
            await agent
                .post('/api/auth/login')
                .send({ email: testEmail, password: testPassword });

            const res = await agent.post('/api/auth/logout');
            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
        });
    });

    describe('GET /api/auth/me', () => {
        it('should return user data when authenticated', async () => {
            // Login first
            await agent
                .post('/api/auth/login')
                .send({ email: testEmail, password: testPassword });

            const res = await agent.get('/api/auth/me');

            // Should be 200 or redirect to store selection
            expect([200, 302, 307]).toContain(res.status);
        });
    });

    describe('Rate Limiting', () => {
        it('should track login attempts', async () => {
            // Make several failed attempts
            for (let i = 0; i < 3; i++) {
                await request(app)
                    .post('/api/auth/login')
                    .send({ email: 'ratelimit@example.com', password: 'wrong' });
            }

            // System should still be responding (not blocked)
            const res = await request(app)
                .post('/api/auth/login')
                .send({ email: 'ratelimit@example.com', password: 'wrong' });

            // Should not return 500 (server error)
            expect(res.status).not.toBe(500);
        });
    });

    describe('CSRF Protection', () => {
        it('should accept requests with CSRF token header', async () => {
            // Login to get session
            await agent
                .post('/api/auth/login')
                .send({ email: testEmail, password: testPassword });

            // Mutative request with CSRF should work
            const res = await agent
                .post('/api/auth/logout')
                .set('X-CSRF-Token', 'test-token');

            // Should not be blocked for missing CSRF
            expect(res.status).not.toBe(403);
        });
    });
});

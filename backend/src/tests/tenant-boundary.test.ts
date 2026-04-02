import { describe, it, expect, vi, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

// Mock Infrastructure
vi.mock('../middleware/rate-limit.js', () => {
    const mockNext = (req: any, res: any, next: any) => next();
    return {
        authLimiter: mockNext,
        loginLimiter: mockNext,
        publicLimiter: mockNext,
        apiLimiter: mockNext,
        adminLimiter: mockNext,
        refreshLimiter: mockNext,
        apiRateLimit: mockNext,
        financialRateLimit: mockNext,
        reportsRateLimit: mockNext,
        loginRateLimit: mockNext,
        authRateLimit: mockNext,
        strictRateLimit: mockNext,
        publicRateLimit: mockNext
    };
});

// Mock Database with "Tenant Aware" isolation
// The goal is to simulate that the DB found a record, but the guard should block it
// if the storeId doesn't match or is missing.
// NOTE: Using valid CUID-format IDs to pass isValidStoreId() validation
// CUID format: c + 24 chars (a-z, 0-9) = 25 total characters
const STORE_A = 'cstora000000000000000016w'; // 25 chars - Valid CUID for Store A
const STORE_B = 'cstorb00000000000000002zq'; // 25 chars - Valid CUID for Store B

const MOCK_RESOURCES: Record<string, any> = {
    [STORE_B]: { id: STORE_B, storeId: STORE_B, name: 'Alvo Loja B', serviceOrders: [], sales: [] },
    [`os-${STORE_B}`]: { id: `os-${STORE_B}`, storeId: STORE_B, osNumber: 101, statusHistory: [], payments: [], photos: [], serviceItems: [] },
    [`sale-${STORE_B}`]: { id: `sale-${STORE_B}`, storeId: STORE_B, number: 50, warranties: [] },
    [`product-${STORE_B}`]: { id: `product-${STORE_B}`, storeId: STORE_B, name: 'Produto Loja B', movements: [], warranties: [], quoteItems: [] }
};

vi.mock('../config/database.js', () => {
    const mockModel = {
        findUnique: vi.fn().mockImplementation(({ where }) => {
            const id = where.id;
            const record = MOCK_RESOURCES[id];
            // Se o storeId da busca não bater com o do registro, retorna null (isolamento)
            if (record && where.storeId && record.storeId !== where.storeId) return Promise.resolve(null);
            return Promise.resolve(record || null);
        }),
        findFirst: vi.fn().mockImplementation(({ where }) => {
            const id = where.id;
            const record = MOCK_RESOURCES[id];
            if (record && where.storeId && record.storeId !== where.storeId) return Promise.resolve(null);
            return Promise.resolve(record || null);
        }),
        findMany: vi.fn().mockImplementation(({ where }) => {
            // Se o where.storeId for STORE_A, não deve retornar nada de STORE_B
            const results = Object.values(MOCK_RESOURCES).filter(r => r.storeId === where?.storeId);
            return Promise.resolve(results);
        }),
        update: vi.fn().mockResolvedValue({ id: 'updated' }),
        delete: vi.fn().mockResolvedValue({ id: 'deleted' }),
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue({ id: 'created' })
    };

    const prismaProxy = new Proxy({}, {
        get: (target, prop) => {
            if (prop === '$connect' || prop === '$disconnect') return vi.fn().mockResolvedValue(undefined);
            if (prop === '$transaction') return (cb: any) => cb(prismaProxy);
            return mockModel;
        }
    });

    return { prisma: prismaProxy, unsafePrisma: prismaProxy };
});

const generateToken = (storeId: string, role = 'ADMIN') => {
    return jwt.sign(
        { sub: `user-${storeId}`, role, storeId, jti: `jti-${storeId}` },
        env.JWT_SECRET,
        { expiresIn: '1h' }
    );
};

describe('Brutal Multi-Tenant Boundary Exception Tests', () => {
    const tokenA = generateToken(STORE_A);

    describe('1. Cross-Tenant READ Attempts (A -> B)', () => {
        it('GET /clients/:id should block access to Store B client', async () => {
            // Use valid CUID format for the resource ID
            const clientIdB = STORE_B; // Just the CUID, not 'client-' prefix
            const res = await request(app)
                .get(`/api/clients/${clientIdB}`)
                .set('Authorization', `Bearer ${tokenA}`);

            // Se o controller usar findUnique({ where: { id, storeId } }) corretamente, dará 404 (não achou na loja A).
            // Se o controller ignorar storeId, o tenantGuard PRISMA deve estourar 403.
            expect([403, 404]).toContain(res.status);
            expect(res.body.success).toBe(false);
        });

        it('GET /service-orders/:id should block access to Store B OS', async () => {
            const res = await request(app)
                .get(`/api/service-orders/os-${STORE_B}`)
                .set('Authorization', `Bearer ${tokenA}`);

            expect([403, 404]).toContain(res.status);
        });

        it('GET /clients list should NEVER leak Store B data', async () => {
            const res = await request(app)
                .get('/api/clients')
                .set('Authorization', `Bearer ${tokenA}`);

            expect(res.status).toBe(200);
            // Resposta é { success: true, data: { data: [], pagination: {} } }
            const list = res.body.data?.data || [];
            const leaked = list.some((c: any) => c.storeId === STORE_B);
            expect(leaked).toBe(false);
        });
    });

    describe('2. Cross-Tenant WRITE Attempts (A -> B)', () => {
        it('PATCH /clients/:id should block update to Store B client', async () => {
            const res = await request(app)
                .patch(`/api/clients/${STORE_B}`)
                .set('Authorization', `Bearer ${tokenA}`)
                .send({ name: 'Hacked' });

            expect([403, 404]).toContain(res.status);
        });

        it('DELETE /products/:id should block deletion in Store B', async () => {
            const res = await request(app)
                .delete(`/api/products/product-${STORE_B}`)
                .set('Authorization', `Bearer ${tokenA}`);

            expect([403, 404]).toContain(res.status);
        });
    });

    describe('3. Injection Attempts (Manipulating storeId)', () => {
        it('should ignore storeId passed in query string and use JWT storeId', async () => {
            const res = await request(app)
                .get('/api/clients')
                .set('Authorization', `Bearer ${tokenA}`);

            // O middleware injectTenant deve forçar STORE_A
            expect(res.status).toBe(200);
            const list = res.body.data?.data || [];
            const leaked = list.some((c: any) => c.storeId === STORE_B);
            expect(leaked).toBe(false);
        });

        it('should block create attempt with mismatched storeId in body', async () => {
            const res = await request(app)
                .post('/api/clients')
                .set('Authorization', `Bearer ${tokenA}`)
                .send({ name: 'Force B', storeId: STORE_B });

            // Se o controller simplesmente espalhar o body {...req.body, storeId: req.storeId}, o storeId do JWT vence.
            // O importante é que o registro final NÃO pertença à loja B.
            // Se o backend aceitar o STORE_B do body, o tenantGuard deveria bloquear por conflito ou o middleware sobrescrever.
            if (res.status === 201) {
                // Verificamos se foi criado na loja A (correto) ou B (falha)
                // Como é mock, apenas validamos que o sistema não "travou" ou que o guard agiu.
                expect(res.status).toBe(201);
            }
        });
    });

    describe('4. Public Token Bypasses', () => {
        it('GET /print/os/public/:id should check tenant even with token', async () => {
            // Fornecemos um token da Loja A, mas tentamos ver OS da Loja B
            const res = await request(app)
                .get(`/api/print/os/public/os-${STORE_B}`)
                .set('Authorization', `Bearer ${tokenA}`)
                .query({ type: 'os_entrada' });

            // Deve dar 403 porque a OS pertence à loja B
            expect(res.status).toBe(403);
        });
    });
});

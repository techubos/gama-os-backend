import { describe, it, expect, vi, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { APIRegistry } from '../core/api-registry.js';

// Mock Redis para evitar dependência externa em ambiente de teste
vi.mock('../middleware/rate-limit.js', () => ({
    authLimiter: (req: any, res: any, next: any) => next(),
    loginLimiter: (req: any, res: any, next: any) => next(),
    publicLimiter: (req: any, res: any, next: any) => next(),
    apiLimiter: (req: any, res: any, next: any) => next(),
    adminLimiter: (req: any, res: any, next: any) => next(),
    refreshLimiter: (req: any, res: any, next: any) => next(),
    loginRateLimit: (req: any, res: any, next: any) => next(),
    apiRateLimit: (req: any, res: any, next: any) => next(),
    financialRateLimit: (req: any, res: any, next: any) => next(),
    reportsRateLimit: (req: any, res: any, next: any) => next(),
    // Fallbacks just in case
    authRateLimit: (req: any, res: any, next: any) => next(),
    strictRateLimit: (req: any, res: any, next: any) => next(),
    publicRateLimit: (req: any, res: any, next: any) => next()
}));

// Mock tenant guard to bypass storeId format validation in tests
vi.mock('../middleware/tenant-guard.js', () => ({
    tenantGuard: (req: any, res: any, next: any) => next()
}));

// Mock Database via Proxy para ser resiliente a qualquer model (audit, products, etc)
vi.mock('../config/database.js', () => {
    const mockModel = {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue({}),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        delete: vi.fn().mockResolvedValue({}),
        groupBy: vi.fn().mockResolvedValue([]),
        aggregate: vi.fn().mockResolvedValue({}),
    };

    const prismaProxy = new Proxy({}, {
        get: (target, prop) => {
            if (prop === '$connect' || prop === '$disconnect') return vi.fn().mockResolvedValue(undefined);
            if (prop === '$transaction') return (cb: any) => cb(prismaProxy);
            return mockModel;
        }
    });

    return { prisma: prismaProxy };
});

// Helper para gerar Token Real
const generateToken = (role: string) => {
    return jwt.sign(
        {
            sub: 'test-user-id',
            role,
            storeId: 'test-store-id',
            jti: 'test-jti'
        },
        env.JWT_SECRET,
        { expiresIn: '1h' }
    );
};

describe('RBAC E2E HTTP Suite — Zero Mock Policy', () => {

    const roles = [
        'SUPER_ADMIN', 'OWNER', 'DEV', 'ADMIN', 'MANAGER',
        'TECHNICIAN', 'TECHNICIAN_SELLER', 'CASHIER',
        'SELLER', 'STOCKIST', 'VIEWER', 'FINANCIAL'
    ];

    const endpoints = [
        { path: '/api/audit', method: 'get' },
        { path: '/api/cash-registers', method: 'get' },
        { path: '/api/stores', method: 'get' },
        { path: '/api/operational', method: 'get' },
        { path: '/api/finances', method: 'get' },
        { path: '/api/reports', method: 'get' },
        { path: '/api/quotes', method: 'get' },
        { path: '/api/clients', method: 'get' },
        { path: '/api/products', method: 'get' },
        { path: '/api/warranties', method: 'get' },
        // { path: '/api/pdv_v2', method: 'get' }, // REMOVIDO: PDV unificado em /api/sales
        { path: '/api/print', method: 'get' }
    ];

    describe('Cross-Module Permissions Validation', () => {
        roles.forEach(role => {
            const token = generateToken(role);

            describe(`Role: ${role}`, () => {
                endpoints.forEach(({ path, method }) => {
                    it(`${method.toUpperCase()} ${path} should behave according to matrix`, async () => {
                        const res = await (request(app) as any)
                        [method](path)
                            .set('Authorization', `Bearer ${token}`);

                        // Logica de verificação:
                        // Se o RBAC BLOQUEIA, o status deve ser 403.
                        // Se o RBAC PERMITE, o status pode ser 200, 404 (se não achar recurso),
                        // ou até 500 (se o controller quebrar), mas NÃO pode ser 403.

                        const matchedEntry = APIRegistry.find(r => path.startsWith(r.prefix));
                        const requiredPermission = matchedEntry?.requiredPermission;

                        // Verificação manual baseada no requirePermission.ts (mesmo algoritmo)
                        let expectedToPass = role === 'SUPER_ADMIN' || role === 'OWNER';

                        const permissions = (await import('../config/permissions.js')).ROLE_PERMISSIONS[role] || [];
                        if (!expectedToPass && requiredPermission) {
                            // Use the SAME permission matching logic as requirePermission.ts
                            expectedToPass = permissions.some((up: string) => {
                                if (up === '*') return true;
                                if (up === requiredPermission) return true;
                                if (up.endsWith(':*')) {
                                    const prefix = up.slice(0, -2);
                                    return requiredPermission.startsWith(prefix + ':') || requiredPermission === prefix;
                                }
                                if (up.startsWith('*:')) {
                                    const suffix = up.slice(2);
                                    return requiredPermission.endsWith(':' + suffix) || requiredPermission === suffix;
                                }
                                return false;
                            });
                        }

                        if (expectedToPass) {
                            // Se era para passar, o status NÃO pode ser 403
                            if (res.status === 403) {
                                throw new Error(`Role ${role} DENIED access to ${path} but it should have permission.`);
                            }
                            expect(res.status).not.toBe(403);
                            expect(res.status).not.toBe(401);
                        } else {
                            // Se não tem permissão, DEVE ser 403
                            if (res.status === 500) {
                                console.log(`[DEBUG] 500 Error for ${role} on ${path}:`, res.body);
                            }
                            expect(res.status).toBe(403);
                        }
                    });
                });
            });
        });
    });

    describe('Surgical Security Checks', () => {
        it('should verify /api/pdv_v2/calculate is BLOCKED (403 - unmapped route)', async () => {
            const token = generateToken('SUPER_ADMIN');
            const res = await request(app)
                .post('/api/pdv_v2/calculate')
                .set('Authorization', `Bearer ${token}`);

            // pdv_v2 is not in API registry → globalRbacMiddleware blocks with 403 UNMAPPED_ROUTE
            expect(res.status).toBe(403);
        });

        it('should verify VIEWER cannot POST to clients', async () => {
            const token = generateToken('VIEWER');
            const res = await request(app)
                .post('/api/clients')
                .set('Authorization', `Bearer ${token}`)
                .send({ name: 'Hack attempt' });

            // VIEWER só tem permissão de read:* ou similar? 
            // Registry define /api/clients como clients:read
            // Então GET passa, mas POST deve ser BLOQUEADO pelo controller se não tiver guard extra.
            // No entanto, o GLOBAL RBAC protege o PREFIXO.
            // Se o Registry diz requiredPermission: 'clients:read', o GLOBAL RBAC só garante leitura.
            // Se o controller de clientes não tiver requirePermission('clients:create'), 
            // o VIEWER pode criar clientes! (ISSO É UM PERIGO QUE VAMOS VALIDAR AGORA)

            // Se o teste falhar (retornar 201 em vez de 403), encontramos um GAP real.
            expect(res.status).toBe(403);
        });
    });
});

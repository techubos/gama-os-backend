import { describe, it, expect, vi } from 'vitest';
import { Request, Response } from 'express';
import { globalRbacMiddleware } from '../middleware/global-rbac.js';
import { APIRegistry } from '../core/api-registry.js';
import { ROLE_PERMISSIONS } from '../config/permissions.js';

// Mock dependentes de middlewares secundários para focar no RBAC
vi.mock('../middleware/auth.js', () => ({
    authenticate: (req: any, res: any, next: any) => next()
}));

vi.mock('../middleware/tenant.js', () => ({
    injectTenant: (req: any, res: any, next: any) => {
        req.storeId = 'test-store-id';
        next();
    }
}));

vi.mock('../middleware/tenant-guard.js', () => ({
    tenantGuard: (req: any, res: any, next: any) => next()
}));

// Helper para simular request Express
const mockRequest = (path: string, role: string) => ({
    path,
    baseUrl: '',
    headers: {},
    user: {
        role,
        sub: 'test-user-id',
        storeId: 'test-store-id',
        permissions: []
    }
} as any);

const mockResponse = () => {
    const res: any = {};
    res.status = vi.fn().mockReturnValue(res);
    res.json = vi.fn().mockReturnValue(res);
    return res;
};

const nextFunction = vi.fn();

describe('RBAC Forensic Suite — Zero Optimism Validation', () => {

    const roles = [
        'SUPER_ADMIN', 'OWNER', 'DEV', 'ADMIN', 'MANAGER',
        'TECHNICIAN', 'TECHNICIAN_SELLER', 'CASHIER',
        'SELLER', 'STOCKIST', 'VIEWER', 'FINANCIAL'
    ];

    const criticalEndpoints = APIRegistry.filter(r => !r.isPublic).map(r => r.prefix);

    describe('Global RBAC Consistency', () => {
        roles.forEach(role => {
            describe(`Role: ${role}`, () => {
                criticalEndpoints.forEach(path => {
                    it(`should handle access to ${path}`, async () => {
                        const req = mockRequest(path, role);
                        const res = mockResponse();
                        nextFunction.mockClear();

                        globalRbacMiddleware(req, res, nextFunction);

                        const matchedModule = APIRegistry.find(r => path.startsWith(r.prefix));
                        const requiredPermission = matchedModule?.requiredPermission;

                        // Se não tem permissão exigida no registry, next() deve ser chamado
                        if (!requiredPermission) {
                            expect(nextFunction).toHaveBeenCalled();
                        } else {
                            // Se tem permissão, verificar contra ROLE_PERMISSIONS
                            const userPermissions = ROLE_PERMISSIONS[role] || [];
                            const [module, action] = requiredPermission.split(':');

                                // Use the SAME permission matching logic as requirePermission.ts
                            const hasPermission = userPermissions.some((up: string) => {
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

                            if (hasPermission) {
                                expect(nextFunction).toHaveBeenCalledWith();
                                expect(res.status).not.toHaveBeenCalledWith(403);
                            } else {
                                // Pode ser via status(403) ou via next(error)
                                const calledWithStatus = res.status.mock.calls.some((c: any[]) => c[0] === 403);
                                const calledWithNextError = nextFunction.mock.calls.some(c =>
                                    c[0] && (c[0].status === 403 || c[0].statusCode === 403 || c[0].message.includes('Permission'))
                                );

                                if (!calledWithStatus && !calledWithNextError) {
                                    throw new Error(`Expected 403 (Perm Denied) for role ${role} on ${path}, but got success.`);
                                }
                            }
                        }
                    });
                });
            });
        });
    });

    describe('Surgical Security Gaps', () => {
        it('should DENY access to /api/audit for non-privileged roles', () => {
            ['CASHIER', 'STOCKIST', 'SELLER', 'TECHNICIAN'].forEach(role => {
                const req = mockRequest('/api/audit', role);
                const res = mockResponse();
                nextFunction.mockClear();
                globalRbacMiddleware(req, res, nextFunction);

                const denied = res.status.mock.calls.some((c: any[]) => c[0] === 403) ||
                    nextFunction.mock.calls.some(c => c[0] && (c[0].status === 403 || c[0].statusCode === 403));
                expect(denied).toBe(true);
            });
        });

        it('should ALLOW access to /api/audit for ADMIN and MANAGER', () => {
            ['ADMIN', 'MANAGER'].forEach(role => {
                const req = mockRequest('/api/audit', role);
                const res = mockResponse();
                nextFunction.mockClear();
                globalRbacMiddleware(req, res, nextFunction);
                expect(nextFunction).toHaveBeenCalledWith();
            });
        });

        it('should PROTECT /api/pdv_v2 (pdvRoutesV2)', () => {
            const req = mockRequest('/api/pdv_v2/calculate', 'VIEWER');
            const res = mockResponse();
            nextFunction.mockClear();
            globalRbacMiddleware(req, res, nextFunction);
            const denied = res.status.mock.calls.some((c: any[]) => c[0] === 403) ||
                nextFunction.mock.calls.some(c => c[0] && (c[0].status === 403 || c[0].statusCode === 403));
            expect(denied).toBe(true);
        });

        it('should ALLOW FINANCIAL roles to access /api/financial', () => {
            const req = mockRequest('/api/financial', 'FINANCIAL');
            const res = mockResponse();
            nextFunction.mockClear();
            globalRbacMiddleware(req, res, nextFunction);
            expect(nextFunction).toHaveBeenCalled();
        });
    });
});

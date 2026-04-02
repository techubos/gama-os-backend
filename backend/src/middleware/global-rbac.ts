import { Request, Response, NextFunction } from 'express';
import { APIRegistry } from '../core/api-registry.js';
import { authenticate } from './auth.js';
import { injectTenant } from './tenant.js';
import { tenantGuard } from './tenant-guard.js';
import { requirePermission } from './permissions.js';

export const globalRbacMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const path = (req.baseUrl || '') + req.path;

    // Find matching registry entry by longest prefix match
    const sortedRegistry = [...APIRegistry].sort((a, b) => b.prefix.length - a.prefix.length);
    const matchedModule = sortedRegistry.find(r => path.startsWith(r.prefix));

    if (!matchedModule) {
        // If not found, fail-safe block unless it's root
        // SECURITY FIX: Removed /uploads bypass - files now require auth
        if (path === '/') {
            return next();
        }
        return res.status(403).json({
            success: false,
            error: { message: 'Access denied', code: 'UNMAPPED_ROUTE' }
        });
    }

    // Public route - bypass authentication entirely
    if (matchedModule.isPublic) {
        return next();
    }

    // Protected route chain:
    // 1. authenticate - validates JWT token
    // 2. injectTenant - extracts and validates storeId from JWT
    // 3. tenantGuard - validates storeId presence and format (defense in depth)
    // 4. requirePermission - validates permission
    authenticate(req, res, (err?: any) => {
        if (err) return next(err);

        // Inject Tenant (storeId) right after authentication
        injectTenant(req, res, (tenantErr?: any) => {
            if (tenantErr) return next(tenantErr);

            // Tenant Guard - validates storeId presence for protected routes
            // This adds defense-in-depth validation beyond injectTenant
            tenantGuard(req, res, (guardErr?: any) => {
                if (guardErr) return next(guardErr);

                // Apply RBAC based on registry
                if (matchedModule.requiredPermission) {
                    requirePermission(matchedModule.requiredPermission)(req, res, next);
                } else {
                    next();
                }
            });
        });
    });
};

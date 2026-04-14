import { Request, Response, NextFunction } from 'express';
import { APIRegistry } from '../core/api-registry.js';
import { authenticate } from './auth.js';
import { injectTenant } from './tenant.js';
import { tenantGuard } from './tenant-guard.js';
import { requirePermission } from './permissions.js';
import { validateCsrfToken } from './csrf.js';

export const globalRbacMiddleware = (req: Request, res: Response, next: NextFunction) => {
    // Normalize path: remove trailing slashes for consistent matching
    const basePath = req.baseUrl || '';
    let path = basePath + req.path;
    // MID-11: Normalize path to prevent prefix matching edge cases
    // Remove trailing slashes but preserve /api prefix
    const normalizedPath = path.replace(/\/+$/, '') || '/';

    // Find matching registry entry by longest prefix match
    // Sort by length descending, then alphabetically for stability
    const sortedRegistry = [...APIRegistry].sort((a, b) => {
        const lengthDiff = b.prefix.length - a.prefix.length;
        if (lengthDiff !== 0) return lengthDiff;
        return a.prefix.localeCompare(b.prefix);
    });

    // Exact match takes priority over prefix match
    // E.g., /api/clients should match /api/clients, not /api/client
    const matchedModule = sortedRegistry.find(r => {
        const normalizedPrefix = r.prefix.replace(/\/+$/, '') || '/';
        // Check if path starts with prefix AND either:
        // 1. Exact match, OR
        // 2. The character after the prefix is a slash (proper prefix)
        if (normalizedPath.startsWith(normalizedPrefix)) {
            const afterPrefix = normalizedPath.slice(normalizedPrefix.length);
            return afterPrefix === '' || afterPrefix.startsWith('/');
        }
        return false;
    });

    if (!matchedModule) {
        // If not found, fail-safe block unless it's root
        // SECURITY FIX: Removed /uploads bypass - files now require auth
        if (normalizedPath === '/') {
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
    // 5. validateCsrfToken - validates CSRF token for mutative methods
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
                    requirePermission(matchedModule.requiredPermission)(req, res, (permErr?: any) => {
                        if (permErr) return next(permErr);
                        // CSRF validation AFTER authentication and permissions
                        validateCsrfToken(req, res, next);
                    });
                } else {
                    // No specific permission required, but still validate CSRF for mutative methods
                    validateCsrfToken(req, res, next);
                }
            });
        });
    });
};

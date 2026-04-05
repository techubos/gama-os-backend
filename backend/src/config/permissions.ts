import { UserRole } from '@prisma/client';

/**
 * ROLE_PERMISSIONS — Sincronizado com Prisma UserRole enum.
 * Cada role do enum DEVE estar aqui. Se faltar, o fallback nega acesso.
 */
export const ROLE_PERMISSIONS: Record<string, string[]> = {
    SUPER_ADMIN: ['*'],
    OWNER: ['*'],
    DEV: ['*'],
    ADMIN: [
        'dashboard:*',
        'clients:*',
        'service_orders:*',
        'os:read',
        'os:create',
        'warranties:*',
        'products:*',
        'inventory:*',
        'sales:*',
        'quotes:*',
        'financial:*',
        'employees:*',
        'reports:*',
        'settings:*',
        'tasks:*',
        'suggestions:*',
        'audit:read'
    ],
    MANAGER: [
        'dashboard:*',
        'clients:*',
        'service_orders:*',
        'os:read',
        'os:create',
        'warranties:*',
        'products:*',
        'inventory:*',
        'sales:*',
        'quotes:*',
        'financial:*',
        'employees:*',
        'reports:*',
        'settings:*',
        'tasks:*',
        'suggestions:*',
        'audit:read'
    ],
    TECHNICIAN: [
        'dashboard:read',
        'clients:read',
        'clients:create',
        'clients:update',
        'service_orders:read',
        'service_orders:update',
        'service_orders:status_update',
        'os:read',
        'os:create',
        'warranties:read',
        'warranties:create',
        'tasks:read',
        'tasks:update',
        'products:read',
        'quotes:read',
        'quotes:create'
    ],
    TECHNICIAN_SELLER: [
        'dashboard:read',
        'clients:*',
        'service_orders:read',
        'service_orders:update',
        'service_orders:status_update',
        'os:read',
        'os:create',
        'warranties:read',
        'warranties:create',
        'sales:*',
        'quotes:*',
        'products:read',
        'tasks:read',
        'tasks:update'
    ],
    SELLER: [
        'dashboard:read',
        'clients:*',
        'sales:*',
        'quotes:*',
        'products:read',
        'warranties:read',
        'warranties:create'
    ],
    CASHIER: [
        'dashboard:read',
        'clients:read',
        'sales:read',
        'sales:create',
        'quotes:read',
        'financial:cash_register:*'
    ],
    FINANCIAL: [
        'dashboard:read',
        'financial:*',
        'reports:read',
        'sales:read',
        'quotes:read',
        'clients:read'
    ],
    STOCKIST: [
        'dashboard:read',
        'products:*',
        'inventory:*'
    ],
    VIEWER: [
        'dashboard:read',
        'clients:read',
        'service_orders:read',
        'products:read',
        'reports:read',
        'suggestions:read',
        'suggestions:create',
        'suggestions:view',
        'suggestions:vote',
        'os:read'
    ]
};

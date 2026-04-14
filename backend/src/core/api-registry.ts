export interface ModuleRegistry {
    prefix: string;
    description: string;
    requiredPermission?: string;
    isPublic: boolean;
}

export const APIRegistry: ModuleRegistry[] = [
    // Public routes that bypass RBAC and Authentication
    { prefix: '/api/auth', description: 'Authentication', isPublic: true },
    { prefix: '/api/health', description: 'HealthCheck', isPublic: true },
    { prefix: '/api/system/health', description: 'System HealthCheck', isPublic: true },
    { prefix: '/api/system/metrics', description: 'Metrics', isPublic: true },
    { prefix: '/api/public', description: 'Public Endpoints (Quotes, webhook, etc)', isPublic: true },
    { prefix: '/api/public/catalogo', description: 'Public Product Catalog', isPublic: true },
    { prefix: '/api/catalog-links', description: 'Product Share Links (Authenticated)', requiredPermission: 'products:read', isPublic: false },
    { prefix: '/api/trial', description: 'Trial Registration', isPublic: true },

    // Protected Routes
    { prefix: '/api/sales', description: 'Sales', requiredPermission: 'sales:read', isPublic: false },
    { prefix: '/api/coupons', description: 'Coupons', requiredPermission: 'coupons:read', isPublic: false },
    { prefix: '/api/affiliates', description: 'Affiliates', requiredPermission: 'affiliates:read', isPublic: false },
    { prefix: '/api/onboarding', description: 'Onboarding', requiredPermission: 'dashboard:read', isPublic: false },
    { prefix: '/api/subscription', description: 'Subscription Management', requiredPermission: 'subscription:read', isPublic: false },
    { prefix: '/api/pdv_v2', description: 'PDV V2', requiredPermission: 'sales:create', isPublic: false },
    // { prefix: '/api/pdv_v2', description: 'PDV V2', requiredPermission: 'sales:create', isPublic: false },
    // { prefix: '/api/pdv-v2', description: 'PDV V2 Alias', requiredPermission: 'sales:create', isPublic: false },
    // { prefix: '/api/pdv', description: 'PDV', requiredPermission: 'sales:create', isPublic: false },
    { prefix: '/api/devices', description: 'Devices (Stock Units)', requiredPermission: 'sales:read', isPublic: false },
    { prefix: '/api/device-purchases', description: 'Device Purchases', requiredPermission: 'sales:create', isPublic: false },
    { prefix: '/api/device-tradeins', description: 'Device Trade-Ins', requiredPermission: 'sales:create', isPublic: false },
    { prefix: '/api/device-sales', description: 'Device Sales', requiredPermission: 'sales:create', isPublic: false },
    { prefix: '/api/device-demands', description: 'Device Demands', requiredPermission: 'sales:read', isPublic: false },
    { prefix: '/api/operational', description: 'Operational Center', requiredPermission: 'dashboard:read', isPublic: false },
    { prefix: '/api/quotes', description: 'Quotes', requiredPermission: 'quotes:read', isPublic: false },
    { prefix: '/api/service-orders', description: 'Service Orders', requiredPermission: 'service_orders:read', isPublic: false },
    { prefix: '/api/os-photos', description: 'Service Order Photos', requiredPermission: 'service_orders:read', isPublic: false },
    { prefix: '/api/tasks', description: 'Tasks', requiredPermission: 'tasks:read', isPublic: false },
    { prefix: '/api/clients', description: 'Clients', requiredPermission: 'clients:read', isPublic: false },
    { prefix: '/api/suggestions', description: 'Suggestions', requiredPermission: 'suggestions:read', isPublic: false },
    { prefix: '/api/products', description: 'Products', requiredPermission: 'products:read', isPublic: false },
    { prefix: '/api/warranties', description: 'Warranty', requiredPermission: 'warranties:read', isPublic: false },
    { prefix: '/api/reports', description: 'Reports', requiredPermission: 'reports:read', isPublic: false },
    { prefix: '/api/financial', description: 'Financial Management', requiredPermission: 'financial:read', isPublic: false },
    { prefix: '/api/cash-registers', description: 'Cash Registers', requiredPermission: 'financial:cash_register:read', isPublic: false },
    { prefix: '/api/card-machines', description: 'Card Machines', requiredPermission: 'financial:read', isPublic: false },
    { prefix: '/api/finances', description: 'Financial Management Alias', requiredPermission: 'financial:read', isPublic: false },
    { prefix: '/api/employees', description: 'Employees', requiredPermission: 'employees:read', isPublic: false },
    { prefix: '/api/goals', description: 'Goals', requiredPermission: 'dashboard:read', isPublic: false },
    { prefix: '/api/teams', description: 'Teams', requiredPermission: 'dashboard:read', isPublic: false },
    { prefix: '/api/audit', description: 'Audit', requiredPermission: 'audit:read', isPublic: false },
    { prefix: '/api/stores', description: 'Stores', requiredPermission: 'settings:read', isPublic: false },
    { prefix: '/api/print', description: 'Print Service', requiredPermission: 'dashboard:read', isPublic: false },
    { prefix: '/api/upload', description: 'Uploads', requiredPermission: 'dashboard:read', isPublic: false },
    { prefix: '/api/dashboard', description: 'Dashboard', requiredPermission: 'dashboard:read', isPublic: false },
    { prefix: '/api/crm', description: 'CRM Funil Comercial', requiredPermission: 'dashboard:read', isPublic: false },
    { prefix: '/api/system', description: 'System Actions', requiredPermission: 'settings:read', isPublic: false }
];

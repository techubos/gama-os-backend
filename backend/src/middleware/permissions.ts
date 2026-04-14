import { Request, Response, NextFunction } from 'express';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
import { AuthenticatedRequest } from '../types/index.js';
import { logger } from '../config/logger.js';
import { ROLE_PERMISSIONS } from '../config/permissions.js';

/**
 * Middleware de RBAC básico.
 * Verifica se o usuário possui a permissão necessária.
 *
 * Hierarquia de roles (SUPER_ADMIN e OWNER têm acesso total):
 * - SUPER_ADMIN: acesso total a tudo
 * - OWNER: acesso total à sua loja
 * - Demais roles: verificação por permissão específica
 *
 * ALIASES: Algumas permissões frontend têm nomes diferentes das backend.
 * Mapeamos elas aqui para manter compatibilidade.
 */
/**
 * PERMISSION ALIASES — Mapeia permissões frontend para backend.
 *
 * Frontend usa nomes simples: "pdv", "clients", "dashboard"
 * Backend usa namespace completo: "sales:create", "clients:*", "dashboard:read"
 *
 * Cada entrada mapeia a permissão frontend → backend permissions.
 */
const PERMISSION_ALIASES: Record<string, string[]> = {
    // PDV / Ponto de Venda — usado em sidebar E PDV screen
    'pdv': ['sales:create', 'sales:read', 'sales:*'],

    // Dashboard
    'dashboard': ['dashboard:read', 'dashboard:*'],

    // Clientes
    'clients': ['clients:read', 'clients:create', 'clients:update', 'clients:delete', 'clients:*'],

    // Ordens de Serviço
    'service_orders': ['service_orders:read', 'service_orders:create', 'service_orders:update', 'service_orders:delete', 'service_orders:*'],

    // Produtos / Estoque
    'products': ['products:read', 'products:create', 'products:update', 'products:delete', 'products:*'],

    // Inventário (mesmo que products)
    'inventory': ['products:read', 'products:create', 'products:update', 'products:delete', 'products:*'],

    // Máquinas de cartão — sem equivalente backend (apenas frontend)
    // 'maquinas_cartao': [],

    // Financeiro
    'financial': ['financial:read', 'financial:*'],
    'financial:cash_register': ['financial:cash_register:read', 'financial:cash_register:*'],

    // Gestão de equipe
    'team_management': ['employees:read', 'employees:create', 'employees:update', 'employees:delete', 'employees:*'],

    // Metas
    // 'goals': [],

    // Centro operacional (alias para service_orders)
    'operational_center': ['service_orders:read', 'service_orders:create', 'service_orders:update', 'service_orders:*'],

    // Garantias
    'warranties': ['warranties:read', 'warranties:create', 'warranties:update', 'warranties:delete', 'warranties:*'],

    // Orçamentos / Quotes
    'budgets': ['quotes:read', 'quotes:create', 'quotes:update', 'quotes:delete', 'quotes:*'],

    // Tarefas
    'tasks': ['tasks:read', 'tasks:create', 'tasks:update', 'tasks:delete', 'tasks:*'],

    // Relatórios
    'reports': ['reports:read', 'reports:*'],

    // Auditoria
    'audit': ['audit:read', 'audit:*'],

    // Impressão — sem equivalente backend
    // 'printing': [],

    // Sugestões
    'suggestions:view': ['suggestions:read', 'suggestions:view', 'suggestions:*'],
    'suggestions:admin': ['suggestions:read', 'suggestions:create', 'suggestions:update', 'suggestions:delete', 'suggestions:*', 'suggestions:admin'],

    // Configurações
    'settings': ['settings:read', 'settings:*'],
};

export const requirePermission = (permission: string) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
        const authReq = req as AuthenticatedRequest;

        if (!authReq.user) {
            next(new ForbiddenError('User not authenticated'));
            return;
        }

        const { role, permissions: explicitPermissions, sub: userId } = authReq.user;

        // Validar se role existe no token (Hardening Passo 4)
        if (!role) {
            logger.error('RBAC ERROR: Role missing in JWT token', { userId });
            next(new UnauthorizedError('Invalid role in token'));
            return;
        }

        // SUPER_ADMIN e OWNER têm acesso total
        if (role === 'SUPER_ADMIN' || role === 'OWNER') {
            next();
            return;
        }

        // Implementar Fallback Universal (Hardening Passo 2 & 3)
        let roleDefaultPermissions = ROLE_PERMISSIONS[role as string];

        if (!roleDefaultPermissions) {
            logger.error('RBAC DENIED: Unknown role — deny by default', { role, userId });
            // DENY by default — roles desconhecidas NÃO recebem permissões
            roleDefaultPermissions = [];
        }

        // Unificar as permissões explícitas com as permissões padrão da role
        const userPermissions = [...((explicitPermissions as string[]) || []), ...roleDefaultPermissions];

        // Expandir aliases de permissão (ex: 'pdv' -> ['sales:create', 'sales:*'])
        const requiredPermissions = [permission, ...(PERMISSION_ALIASES[permission] || [])];

        const hasPermission = requiredPermissions.some(requiredPerm => {
            return userPermissions.some((up: string) => {
                if (up === '*') return true;
                if (up === requiredPerm) return true;
                if (up.endsWith(':*')) {
                    const prefix = up.slice(0, -2);
                    return requiredPerm.startsWith(prefix + ':') || requiredPerm === prefix;
                }
                if (up.startsWith('*:')) {
                    const suffix = up.slice(2);
                    return requiredPerm.endsWith(':' + suffix) || requiredPerm === suffix;
                }
                return false;
            });
        });

        if (!hasPermission) {
            logger.warn('Permission denied', {
                userId,
                storeId: authReq.storeId,
                requiredPermission: permission,
                userPermissions,
                role,
            });

            next(new ForbiddenError(`Permission '${permission}' required`));
            return;
        }

        next();
    };
};

/**
 * Middleware de RBAC para múltiplas permissões.
 * Permite acesso se o usuário possuir PELO MENOS UMA das permissões listadas.
 */
export const requireAnyPermission = (permissionsList: string[]) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
        const authReq = req as AuthenticatedRequest;

        if (!authReq.user) {
            next(new ForbiddenError('User not authenticated'));
            return;
        }

        const { role, permissions: explicitPermissions, sub: userId } = authReq.user;

        // Validar se role existe no token (Hardening Passo 4)
        if (!role) {
            logger.error('RBAC ERROR: Role missing in JWT token', { userId });
            next(new UnauthorizedError('Invalid role in token'));
            return;
        }

        // SUPER_ADMIN e OWNER têm acesso total
        if (role === 'SUPER_ADMIN' || role === 'OWNER') {
            next();
            return;
        }

        // Implementar Fallback Universal (Hardening Passo 2 & 3)
        let roleDefaultPermissions = ROLE_PERMISSIONS[role as string];

        if (!roleDefaultPermissions) {
            logger.error('RBAC DENIED: Unknown role (Any) — deny by default', { role, userId });
            // DENY by default — roles desconhecidas NÃO recebem permissões
            roleDefaultPermissions = [];
        }

        // Unificar as permissões explícitas com as permissões padrão da role
        const userPermissions = [...((explicitPermissions as string[]) || []), ...roleDefaultPermissions];

        // Expandir todas as permissõesRequired com aliases
        const allRequiredPermissions = permissionsList.flatMap(p => [p, ...(PERMISSION_ALIASES[p] || [])]);

        const hasAny = allRequiredPermissions.some(requiredPerm => {
            return userPermissions.some((up: string) => {
                if (up === '*') return true;
                if (up === requiredPerm) return true;
                if (up.endsWith(':*')) {
                    const prefix = up.slice(0, -2);
                    return requiredPerm.startsWith(prefix + ':') || requiredPerm === prefix;
                }
                if (up.startsWith('*:')) {
                    const suffix = up.slice(2);
                    return requiredPerm.endsWith(':' + suffix) || requiredPerm === suffix;
                }
                return false;
            });
        });

        if (!hasAny) {
            logger.warn('Permission denied (Any)', {
                userId,
                storeId: authReq.storeId,
                requiredAny: permissionsList,
                userPermissions,
                role,
            });

            next(new ForbiddenError(`Any of permissions [${permissionsList.join(', ')}] required`));
            return;
        }

        next();
    };
};


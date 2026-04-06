/**
 * Utilitário central para multi-tenancy (GAMA OS)
 * Garante que storeId nunca seja bypassado em clauses dinâmicas.
 */
import { AppError } from './errors.js';

export class TenantUtils {
    /**
     * Mescla filtros de negócio com a guarda obrigatória de storeId.
     * Previne injeção de storeId vindo de inputs do usuário.
     * 
     * @param storeId - ID da loja logada
     * @param customWhere - Cláusula where vinda do request ou lógica de negócio
     * @returns Cláusula where sanitizada com storeId garantido
     */
    /**
     * Deep sanitize an object to remove any field containing storeId or tenantId.
     * This prevents nested attacks like { 'storeId.subfield': value } or
     * { 'data.storeId': value } from bypassing tenant isolation.
     */
    static deepSanitize(obj: any, depth: number = 0): any {
        // Prevent infinite recursion
        if (depth > 10) return obj;
        if (!obj || typeof obj !== 'object') return obj;

        if (Array.isArray(obj)) {
            return obj.map(item => this.deepSanitize(item, depth + 1));
        }

        const sanitized: any = {};
        for (const key of Object.keys(obj)) {
            // Check if key contains 'storeId' or 'tenantId' (case-insensitive)
            const lowerKey = key.toLowerCase();
            if (lowerKey.includes('storeid') || lowerKey.includes('tenantid')) {
                // Skip this field entirely
                continue;
            }

            const value = obj[key];
            if (value && typeof value === 'object') {
                sanitized[key] = this.deepSanitize(value, depth + 1);
            } else {
                sanitized[key] = value;
            }
        }

        return sanitized;
    }

    static tenantWhere(storeId: string, customWhere: any = {}) {
        // Deep sanitize to prevent nested storeId/tenantId injection
        const sanitizedWhere = this.deepSanitize(customWhere);
        const { storeId: _s, tenantId: _t, ...safeWhere } = sanitizedWhere;

        return {
            ...safeWhere,
            storeId
        };
    }

    /**
     * Valida se um objeto contém campos protegidos de multi-tenant ou segurança.
     * Útil para validar data em updates/creates.
     */
    static validateSafeFields(data: any, forbiddenFields: string[] = ['storeId', 'tenantId', 'userId', 'role']) {
        // Deep sanitize input first
        const sanitized = this.deepSanitize(data);

        // Check for any key containing storeId or tenantId (nested or direct)
        const keys = Object.keys(sanitized);
        const unsafe = keys.filter(k => {
            const lowerK = k.toLowerCase();
            return forbiddenFields.includes(k) || lowerK.includes('storeid') || lowerK.includes('tenantid');
        });

        if (unsafe.length > 0) {
            throw new AppError(`Tentativa de manipular campos protegidos: ${unsafe.join(', ')}`, 403);
        }
    }
}

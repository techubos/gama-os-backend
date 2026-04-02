/**
 * Utilitário central para multi-tenancy (GAMA OS)
 * Garante que storeId nunca seja bypassado em clauses dinâmicas.
 */

export class TenantUtils {
    /**
     * Mescla filtros de negócio com a guarda obrigatória de storeId.
     * Previne injeção de storeId vindo de inputs do usuário.
     * 
     * @param storeId - ID da loja logada
     * @param customWhere - Cláusula where vinda do request ou lógica de negócio
     * @returns Cláusula where sanitizada com storeId garantido
     */
    static tenantWhere(storeId: string, customWhere: any = {}) {
        // Remove storeId/tenantId se existirem no input para prevenir overwrite malicioso
        const { storeId: _s, tenantId: _t, ...safeWhere } = customWhere;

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
        const keys = Object.keys(data);
        const unsafe = keys.filter(k => forbiddenFields.includes(k));

        if (unsafe.length > 0) {
            const { AppError } = require('./errors.js');
            throw new AppError(`Tentativa de manipular campos protegidos: ${unsafe.join(', ')}`, 403);
        }
    }
}

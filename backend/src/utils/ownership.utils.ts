import { prisma } from '../config/database.js';
import { NotFoundError } from './errors.js';
import { PrismaClient } from '@prisma/client';

/**
 * 🛡️ Helper Central de Ownership (GAMA OS)
 * Garante que relacionamentos entre entidades respeitem o isolamento de tenant.
 * Usa 404 (NotFound) no escopo da unidade para evitar vazamento de existência cross-tenant.
 */
export class OwnershipHelper {
    /**
     * Mapa de modelos suportados para labels amigáveis.
     * Serve também como validador de tipos para as chaves do Prisma.
     */
    private static readonly modelLabels: Record<string, string> = {
        client: 'Cliente',
        user: 'Usuário/Vendedor',
        cardMachine: 'Maquininha',
        bankAccount: 'Conta Bancária',
        transactionCategory: 'Categoria',
        costCenter: 'Centro de Custo',
        sale: 'Venda',
        serviceOrder: 'Ordem de Serviço',
        product: 'Produto',
    };

    /**
     * Valida se uma ou mais entidades pertencem à loja informada.
     * 
     * @param model Nome da propriedade no PrismaClient (ex: 'client', 'bankAccount')
     * @param id ID ou Array de IDs para validar
     * @param storeId ID da loja que deve ser a proprietária
     * @param tx Cliente Prisma opcional (para uso dentro de transações)
     */
    static async validate(
        model: keyof typeof OwnershipHelper.modelLabels,
        id: string | string[] | null | undefined,
        storeId: string,
        tx?: any // Tx é tipado dinamicamente pelo Prisma, mantemos flexibilidade controlada
    ): Promise<void> {
        if (!id) return;

        const prismaClient = tx || prisma;
        const ids = Array.isArray(id) ? id : [id];
        const uniqueIds = [...new Set(ids.filter(Boolean))] as string[];

        if (uniqueIds.length === 0) return;

        // Validação dinâmica via Prisma Client
        // Usamos count() para eficiência máxima (INDEX ONLY scan no DB)
        const count = await (prismaClient[model] as any).count({
            where: {
                id: { in: uniqueIds },
                storeId
            }
        });

        if (count !== uniqueIds.length) {
            const label = this.modelLabels[model] || 'Recurso';
            throw new NotFoundError(`${label} não encontrado nesta unidade`);
        }
    }
}

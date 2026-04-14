import { prisma } from '../../../config/database.js';
import { parseDateRange } from '../utils/date-range.js';

// Mapeamento Tipado e Estrito (Elimina (prisma as any))
const MODEL_REGISTRY: Record<string, any> = {
    serviceOrder: prisma.serviceOrder,
    sale: prisma.sale,
    product: prisma.product,
    client: prisma.client,
    user: prisma.user,
    financialTransaction: prisma.financialTransaction,
    warranty: prisma.warranty
};

// Campos proibidos em qualquer filtro por motivos de segurança e multi-tenancy
const FORBIDDEN_FILTER_FIELDS = ['storeId', 'tenantId', 'userId', 'role', 'password', 'passwordHash', 'permissions'];

// Campos permitidos por módulo (Allow-list)
const ALLOWED_FIELDS: Record<string, string[]> = {
    serviceOrder: ['id', 'createdAt', 'status', 'totalAmount', 'laborCost', 'partsCost', 'technicianId', 'clientId', 'osNumber', 'deviceBrand', 'deviceModel', 'priority'],
    sale: ['id', 'createdAt', 'status', 'netAmount', 'grossAmount', 'discount', 'sellerId', 'clientId', 'number', 'type'],
    product: ['id', 'createdAt', 'name', 'brand', 'category', 'stock', 'minStock', 'salePrice', 'costPrice', 'sku', 'barcode'],
    client: ['id', 'createdAt', 'name', 'email', 'phone', 'cpfCnpj', 'city', 'state'],
    user: ['id', 'createdAt', 'name', 'email', 'role', 'isActive', 'hiringDate'],
    financialTransaction: ['id', 'createdAt', 'type', 'status', 'amount', 'categoryId', 'costCenterId', 'accountId', 'dueDate', 'paidDate'],
    warranty: ['id', 'createdAt', 'status', 'type', 'endDate', 'clientId', 'productId', 'serviceOrderId', 'saleId']
};

export class BuilderEngine {
    /**
     * Constrói o objeto WHERE do Prisma de forma segura e sanitizada.
     */
    private static buildSecureWhere(storeId: string, module: string, filters: any[]) {
        const allowed = ALLOWED_FIELDS[module] || [];
        const where: any = { storeId };

        for (const f of filters) {
            if (!f.field || f.value === undefined) continue;

            const field = f.field;

            // 1. Bloqueio de campos proibidos (Black-list)
            if (FORBIDDEN_FILTER_FIELDS.includes(field)) {
                throw new Error(`Acesso negado ao campo protegido: ${field}`);
            }

            // 2. Validação de campos permitidos (Allow-list)
            if (!allowed.includes(field)) {
                throw new Error(`Campo não permitido para filtros no módulo ${module}: ${field}`);
            }

            // Tratamento especial para datas
            if (field.toLowerCase().includes('date') || field.toLowerCase().includes('createdat')) {
                const { start, end } = parseDateRange(f.value, f.value);
                where[field] = { gte: start, lte: end };
                continue;
            }

            // Operadores padrão
            const operator = f.operator || 'equals';
            if (operator === 'contains') {
                where[field] = { contains: f.value, mode: 'insensitive' };
            } else if (['gt', 'gte', 'lt', 'lte'].includes(operator)) {
                where[field] = { [operator]: Number(f.value) };
            } else if (operator === 'in' && Array.isArray(f.value)) {
                where[field] = { in: f.value };
            } else {
                where[field] = f.value;
            }
        }

        return where;
    }

    /**
     * Gera relatório dinâmico com Cursor Pagination e tipagem estrita.
     */
    static async generateReport(storeId: string, config: any) {
        const {
            module,
            fields,
            filters = [],
            cursor,
            take = 50
        } = config;

        const prismaModule = MODEL_REGISTRY[module];
        if (!prismaModule) {
            throw new Error(`Módulo de relatório não suportado: ${module}`);
        }

        // SECURITY: Enforce max take to prevent DoS
        const maxTake = Math.min(Number(take) || 50, 1000);
        const effectiveTake = maxTake;

        // 1. Construir WHERE Seguro
        const where = this.buildSecureWhere(storeId, module, filters);

        // 2. Construir SELECT Seguro
        const allowed = ALLOWED_FIELDS[module] || [];
        const select = fields?.reduce((acc: any, f: string) => {
            if (allowed.includes(f) || f === 'id') {
                acc[f] = true;
            }
            return acc;
        }, { id: true });

        // 3. Execução com Paginação por Cursor
        const data = await prismaModule.findMany({
            where: { ...where, storeId },
            select: Object.keys(select).length > 1 ? select : undefined,
            take: effectiveTake + 1,
            cursor: cursor ? { id: cursor } : undefined,
            skip: cursor ? 1 : 0,
            orderBy: { createdAt: 'desc' }
        });

        const hasNextPage = data.length > effectiveTake;
        const results = hasNextPage ? data.slice(0, -1) : data;
        const nextCursor = hasNextPage ? results[results.length - 1].id : null;

        const total = await prismaModule.count({ where });

        return {
            data: results,
            meta: {
                total,
                nextCursor,
                hasNextPage,
                module,
                count: results.length
            }
        };
    }

    /**
     * Engine de Agregação Bruta
     */
    static async aggregateData(storeId: string, config: any) {
        const { module, filters = [], metric, field } = config;
        const prismaModule = MODEL_REGISTRY[module];

        if (!prismaModule || !prismaModule.aggregate) {
            throw new Error(`Agregação não suportada para o módulo: ${module}`);
        }

        // Validar se o campo da métrica é permitido
        const allowed = ALLOWED_FIELDS[module] || [];
        if (!allowed.includes(field)) {
            throw new Error(`Campo não permitido para agregação no módulo ${module}: ${field}`);
        }

        // Validar metric contra allow-list de métodos Prisma (previne injeção)
        const VALID_METRICS = ['_count', '_sum', '_avg', '_min', '_max'];
        if (!VALID_METRICS.includes(`_${metric}`)) {
            throw new Error(`Métrica inválida: ${metric}. Allowed: ${VALID_METRICS.join(', ')}`);
        }

        const where = this.buildSecureWhere(storeId, module, filters);

        const result = await prismaModule.aggregate({
            where: { ...where, storeId },
            [`_${metric}`]: { [field]: true }
        });

        return result;
    }
}


import { prisma } from '../../config/database.js';
import { NotFoundError, ConflictError } from '../../utils/errors.js';
import { CreateProductInput, UpdateProductInput, ListProductsInput, StockEntryInput, ListMovementsInput } from './product.schemas.js';
import { Prisma } from '@prisma/client';
import { FinancialEngine } from '../../services/financial-engine.js';
import { cacheService } from '../../services/cache.service.js';

export class ProductService {
    /**
     * Lista produtos com paginação, busca e filtros.
     * SEMPRE filtra por storeId (multi-tenancy).
     */
    static async list(storeId: string, input: ListProductsInput) {
        const { page, limit, search, category, brand, status, sortBy, sortOrder } = input;
        const skip = (page - 1) * limit;

        // Cache key basado en parámetros de consulta
        const cacheKey = cacheService.buildCacheKey('product-list', storeId, {
            page, limit, search, category, brand, status, sortBy, sortOrder
        });
        
        const cached = await cacheService.getCache(cacheKey);
        if (cached) return cached;

        const conditions: Prisma.ProductWhereInput[] = [{ storeId }];

        if (category) conditions.push({ category });
        if (brand) conditions.push({ brand });

        if (status === 'in_stock') conditions.push({ stock: { gt: 0 } });
        else if (status === 'out_of_stock') conditions.push({ stock: { lte: 0 } });
        // ✅ Otimizado: Filtro de estoque baixo nativo no Banco de Dados
        else if (status === 'low_stock') {
            // CRÍTICO: Antes fazia full table scan buscando TODOS produtos e filtrando em memória
            // Agora usa $queryRaw para filtrar no banco (indices compostos storeId+stock)
            const lowStockIds = await prisma.$queryRaw<{ id: string }[]>`
                SELECT id FROM "Product"
                WHERE "storeId" = ${storeId}
                AND "stock" > 0
                AND "stock" <= "minStock"
                AND "minStock" > 0
                LIMIT 1000
            `;
            conditions.push({
                id: { in: lowStockIds.map((r: { id: string }) => r.id) }
            });
        }

        if (input.onlyAvailable) {
            // REGRA FORENSE MÁXIMA: Se o usuário quer apenas o disponível, ocultamos TUDO que tiver stock <= 0.
            conditions.push({ stock: { gt: 0 } });
        }

        if (search) {
            conditions.push({
                OR: [
                    { name: { contains: search, mode: 'insensitive' } },
                    { sku: { contains: search, mode: 'insensitive' } },
                    { barcode: { contains: search, mode: 'insensitive' } },
                ]
            });
        }

        const where: Prisma.ProductWhereInput = { AND: conditions };

        const [products, total] = await Promise.all([
            prisma.product.findMany({
                where: { storeId, ...where },
                skip,
                take: limit,
                orderBy: { [sortBy!]: sortOrder },
            }),
            prisma.product.count({ where }),
        ]);

        // Decorate products with financial metrics
        const productsWithMetrics = products.map((p: any) => ({
            ...p,
            metrics: FinancialEngine.calculateProductMetrics(p.salePrice, p.costPrice)
        }));

        // Get global stats for the store (not just this paginated result)
        const [sumAgg, lowCount, outCount, onlineCount, inStockCount] = await Promise.all([
            prisma.$queryRaw<{ total: number }[]>`
                SELECT SUM("costPrice" * "stock") as total 
                FROM "Product" 
                WHERE "storeId" = ${storeId} AND "stock" > 0
            `,
            // Cannot do generic Prisma aggregate with fields compared to each other, so using Raw or manual count if needed.
            // Using raw exactly due to minStock compare
            prisma.$queryRaw<{ count: number }[]>`
                SELECT COUNT(*) as count 
                FROM "Product" 
                WHERE "storeId" = ${storeId} AND "stock" > 0 AND "stock" <= "minStock"
            `,
            prisma.product.count({
                where: { storeId, stock: { lte: 0 } }
            }),
            prisma.product.count({
                where: { storeId, showOnline: true }
            }),
            prisma.product.count({
                where: { storeId, stock: { gt: 0 } }
            })
        ]);

        const summary = {
            totalValue: sumAgg[0]?.total ? Number(sumAgg[0].total) : 0,
            lowStock: lowCount[0]?.count ? Number(lowCount[0].count) : 0,
            outOfStock: outCount,
            onlineProducts: onlineCount,
            inStock: inStockCount
        };

        const result = {
            products: productsWithMetrics,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
            summary,
        };

        // Cache por 60 segundos
        await cacheService.setCache(cacheKey, result, 60);
        
        return result;
    }


    /**
     * Lista produtos públicos (sem storeId, para portal/externo).
     * TODO: Implementar conforme necessidade do portal.
     */
    static async listPublic() {
        // Placeholder - implementação depende de requisitos do portal
        return [];
    }

    /**
     * Cria um novo produto.
     */
    static async create(storeId: string, input: CreateProductInput) {
        // ✅ ATOMIC: Verificar SKU e criar produto dentro da mesma transação
        const product = await prisma.$transaction(async (tx: typeof prisma) => {
            // Verificar duplicata por SKU dentro da loja (se enviado)
            if (input.sku) {
                const existing = await tx.product.findFirst({
                    where: { storeId, sku: input.sku },
                });
                if (existing) {
                    throw new ConflictError('Product with this SKU already exists');
                }
            }

            const product = await tx.product.create({
                data: {
                    storeId,
                    name: input.name,
                    brand: input.brand || null,
                    category: input.category,
                    sku: input.sku || null,
                    barcode: input.barcode || null,
                    description: input.description || null,
                    photos: input.photos || [],
                    costPrice: input.costPrice,
                    salePrice: input.salePrice,
                    stock: input.stock,
                    minStock: input.minStock,
                    location: input.location || null,
                    supplierId: input.supplierId || null,
                    warrantyDays: input.warrantyDays,
                    isSerialized: input.isSerialized,
                    sellInPdv: input.sellInPdv,
                    useInOs: input.useInOs,
                    showOnline: input.showOnline,
                    allowNegative: input.allowNegative,
                    isOnDemand: input.isOnDemand,
                },
            });

            // if starting with stock > 0, we can automatically log a movement
            if (input.stock > 0) {
                await tx.stockMovement.create({
                    data: {
                        storeId,
                        productId: product.id,
                        type: 'ENTRY',
                        quantity: input.stock,
                        costPrice: input.costPrice,
                        reason: 'Estoque inicial',
                        operatorId: 'SYSTEM', // can be adjusted if we pass userId
                    }
                });
            }

            return product;
        });

        // Invalidar cache de lista
        await cacheService.invalidateCache(`v1:product-list:${storeId}:*`);

        return product;
    }

    /**
     * Retorna produto pelo ID.
     */
    static async getById(storeId: string, productId: string) {
        const product = await prisma.product.findFirst({
            where: { id: productId, storeId },
            include: {
                movements: {
                    orderBy: { createdAt: 'desc' },
                    take: 50,
                },
            },
        });

        if (!product) {
            throw new NotFoundError('Product');
        }

        // Add metrics
        return {
            ...product,
            metrics: FinancialEngine.calculateProductMetrics(product.salePrice, product.costPrice)
        };
    }

    /**
     * Atualiza um produto.
     */
    static async update(storeId: string, productId: string, input: UpdateProductInput) {
        const existing = await prisma.product.findFirst({
            where: { id: productId, storeId },
        });

        if (!existing) {
            throw new NotFoundError('Product');
        }

        if (input.sku && input.sku !== existing.sku) {
            const duplicate = await prisma.product.findFirst({
                where: { storeId, sku: input.sku, NOT: { id: productId } },
            });
            if (duplicate) throw new ConflictError('Product with this SKU already exists');
        }

        const updateData: Prisma.ProductUpdateInput = {};
        if (input.name !== undefined) updateData.name = input.name;
        if (input.brand !== undefined) updateData.brand = input.brand || null;
        if (input.category !== undefined) updateData.category = input.category;
        if (input.sku !== undefined) updateData.sku = input.sku || null;
        if (input.barcode !== undefined) updateData.barcode = input.barcode || null;
        if (input.description !== undefined) updateData.description = input.description || null;
        if (input.photos !== undefined) updateData.photos = input.photos || [];
        if (input.costPrice !== undefined) updateData.costPrice = input.costPrice;
        if (input.salePrice !== undefined) updateData.salePrice = input.salePrice;

        // Stock shouldn't be updated directly via 'update'. Must use movements!
        // if (input.stock !== undefined) updateData.stock = input.stock;

        if (input.minStock !== undefined) updateData.minStock = input.minStock;
        if (input.location !== undefined) updateData.location = input.location || null;
        if (input.supplierId !== undefined) updateData.supplierId = input.supplierId || null;
        if (input.warrantyDays !== undefined) updateData.warrantyDays = input.warrantyDays;
        if (input.isSerialized !== undefined) updateData.isSerialized = input.isSerialized;
        if (input.sellInPdv !== undefined) updateData.sellInPdv = input.sellInPdv;
        if (input.useInOs !== undefined) updateData.useInOs = input.useInOs;
        if (input.showOnline !== undefined) updateData.showOnline = input.showOnline;
        if (input.allowNegative !== undefined) updateData.allowNegative = input.allowNegative;
        if (input.isOnDemand !== undefined) updateData.isOnDemand = input.isOnDemand;

        const product = await prisma.product.update({
            where: { id: productId, storeId },
            data: updateData,
        });

        // Invalidar cache de lista e detail
        await cacheService.invalidateCache(`v1:product-list:${storeId}:*`);
        await cacheService.invalidateCache(`v1:product-detail:${storeId}:*`);

        return product;
    }

    /**
     * Entrada de Estoque
     */
    static async addStockEntry(storeId: string, productId: string, operatorId: string, input: StockEntryInput) {
        // Run as a transaction: add movement and increase stock
        const product = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            const prod = await tx.product.findFirst({
                where: { id: productId, storeId }
            });

            if (!prod) throw new NotFoundError('Product');

            const appliedCostPrice = input.costPrice !== undefined ? input.costPrice : prod.costPrice;

            await tx.stockMovement.create({
                data: {
                    storeId,
                    productId,
                    type: 'ENTRY',
                    quantity: input.quantity,
                    costPrice: appliedCostPrice,
                    reason: input.reason || 'Entrada manual de estoque',
                    operatorId,
                    referenceId: input.referenceId || null
                }
            });

            const updatedProd = await tx.product.update({
                where: { id: productId, storeId },
                data: {
                    stock: { increment: input.quantity }
                    // if costPrice changes, we could average it here too, but simple approach is fine for now
                }
            });

            return updatedProd;
        });

        return product;
    }

    /**
     * Lista todas as movimentações de estoque da loja.
     */
    static async listMovements(storeId: string, input: ListMovementsInput) {
        const { page, limit, productId, type, startDate, endDate } = input;
        const skip = (page - 1) * limit;

        const where: Prisma.StockMovementWhereInput = { storeId };

        if (productId) where.productId = productId;
        if (type) where.type = type;

        if (startDate || endDate) {
            where.createdAt = {};
            if (startDate) where.createdAt.gte = new Date(startDate);
            if (endDate) where.createdAt.lte = new Date(endDate);
        }

        const [results, total] = await Promise.all([
            prisma.stockMovement.findMany({
                where: { storeId, ...where },
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    product: {
                        select: {
                            name: true,
                            sku: true,
                        },
                    },
                },
            }),
            prisma.stockMovement.count({ where }),
        ]);

        return {
            movements: results,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
    }

    /**
     * Deduz estoque para itens consumidos em uma OS
     * Com idempotência: não baixa duas vezes para mesma OS+item
     * @param storeId ID da loja
     * @param osId ID da OS que está sendo finalizada
     * @param items Array de {productId, quantity} consumidos
     * @param operatorId ID do usuário que finalizou
     * @returns {deducted: number, skipped: number, errors: string[]}
     */
    static async deductStockFromOs(
        storeId: string,
        osId: string,
        items: { productId: string; quantity: number }[],
        operatorId: string
    ) {
        const result = { deducted: 0, skipped: 0, errors: [] as string[] };

        // ✅ ATOMIC: Todas as deduções de estoque em uma única transação
        // Isso impede deduções parciais se ocorrer algum erro no meio do processo
        await prisma.$transaction(async (tx: typeof prisma) => {
            for (const item of items) {
                if (item.quantity <= 0) continue;

                // IDEMPOTÊNCIA: verifica se já existe movimento para esta OS+produto
                const existingMovement = await tx.stockMovement.findFirst({
                    where: {
                        referenceId: osId,
                        productId: item.productId,
                        type: 'OS',
                    },
                });

                if (existingMovement) {
                    result.skipped++;
                    continue; // não foi deduzido
                }

                // Busca produto atual
                const product = await tx.product.findFirst({
                    where: { id: item.productId, storeId },
                });

                if (!product) {
                    result.errors.push(`Produto ${item.productId} não encontrado`);
                    continue;
                }

                // Verifica se permite estoque negativo
                if (product.stock - item.quantity < 0 && !product.allowNegative) {
                    result.errors.push(
                        `Estoque insuficiente para ${product.name} (atual: ${product.stock}, necessário: ${item.quantity})`
                    );
                    continue;
                }

                // Cria registro de movimento
                await tx.stockMovement.create({
                    data: {
                        storeId,
                        productId: item.productId,
                        type: 'OS',
                        quantity: -item.quantity, // negativo = saída
                        costPrice: product.costPrice,
                        referenceId: osId,
                        reason: `Consumo em OS #${osId.slice(-6)}`,
                        operatorId,
                    },
                });

                // Atualiza estoque do produto
                await tx.product.update({
                    where: { id: item.productId },
                    data: {
                        stock: { decrement: item.quantity },
                    },
                });

                result.deducted++;
            }
        });

        return result;
    }

    /**
     * Retorna lista de produtos críticos (abaixo do mínimo ou zerados)
     * @param storeId ID da loja
     * @param options filtros adicionais
     */
    static async getCriticalProducts(
        storeId: string,
        options?: { includeOutOfStock?: boolean; includeLowStock?: boolean }
    ) {
        const includeOut = options?.includeOutOfStock ?? true;
        const includeLow = options?.includeLowStock ?? true;

        const where: Prisma.ProductWhereInput = {
            storeId,
        };

        // Produtos zerados
        if (includeOut) {
            where.OR = [{ stock: { lte: 0 } }];
        }

        // Produtos abaixo do mínimo - usando workaround para acessar minStock
        if (includeLow) {
            where.OR = where.OR || [];
            // Filtragem será feita manualmente após buscar todos os produtos ativos
            // Aqui não aplicamos filtro por minStock via Prisma (não suporta comparação entre campos)
        }

        // Se ambos ativos, usa AND com OR interno (Prisma não suporta bem, filtramos manual)
        const products = await prisma.product.findMany({
            where: { storeId },
            select: {
                id: true,
                name: true,
                sku: true,
                stock: true,
                minStock: true,
                category: true,
                costPrice: true,
                salePrice: true,
            },
            orderBy: { stock: 'asc' },
        });

        // Filtro manual para críticos
        const critical = products.filter((p: typeof products[number]) => {
            const isOutOfStock = p.stock <= 0;
            const isLowStock = p.stock > 0 && p.stock <= p.minStock;
            return (includeOut && isOutOfStock) || (includeLow && isLowStock);
        });

        return {
            critical,
            summary: {
                outOfStock: critical.filter((p: typeof products[number]) => p.stock <= 0).length,
                lowStock: critical.filter((p: typeof products[number]) => p.stock > 0 && p.stock <= p.minStock).length,
                total: critical.length,
            },
        };
    }

    /**
     * Valida se produtos podem ser usados em uma OS
     * Retorna erros de bloqueio e avisos
     * @param storeId ID da loja
     * @param items Array de {productId, quantity} a validar
     * @returns {blocked: ProductValidationError[], warnings: ProductValidationError[]}
     */
    static async validateProductsForOs(
        storeId: string,
        items: { productId: string; quantity: number }[]
    ) {
        const result = { blocked: [] as ProductValidationError[], warnings: [] as ProductValidationError[] };

        for (const item of items) {
            if (!item.productId) continue;

            const product = await prisma.product.findFirst({
                where: { id: item.productId, storeId },
                select: { id: true, name: true, stock: true, minStock: true, allowNegative: true }
            });

            if (!product) {
                result.blocked.push({
                    productId: item.productId,
                    productName: 'Produto não encontrado',
                    reason: 'PRODUCT_NOT_FOUND',
                    message: 'Produto não encontrado',
                });
                continue;
            }

            // Regra: stock = 0 E allowNegative = false → BLOQUEAR
            if (product.stock <= 0 && !product.allowNegative) {
                result.blocked.push({
                    productId: product.id,
                    productName: product.name,
                    reason: 'OUT_OF_STOCK',
                    message: `Produto "${product.name}" sem estoque e não permite negativo`,
                    currentStock: product.stock,
                });
                continue;
            }

            // Regra: allowNegative = true → AVISO (permite mas alerta)
            if (product.allowNegative && product.stock <= 0) {
                result.warnings.push({
                    productId: product.id,
                    productName: product.name,
                    reason: 'ALLOW_NEGATIVE',
                    message: `Produto "${product.name}" permite estoque negativo`,
                    currentStock: product.stock,
                });
            }

            // Regra: stock > 0 E stock <= minStock → AVISO
            if (product.stock > 0 && product.stock <= product.minStock) {
                result.warnings.push({
                    productId: product.id,
                    productName: product.name,
                    reason: 'LOW_STOCK',
                    message: `Produto "${product.name}" com estoque baixo (${product.stock}/${product.minStock})`,
                    currentStock: product.stock,
                    minStock: product.minStock,
                });
            }
        }

        return result;
    }
}

// Tipos auxiliares para validação
interface ProductValidationError {
    productId: string;
    productName: string;
    reason: 'PRODUCT_NOT_FOUND' | 'OUT_OF_STOCK' | 'LOW_STOCK' | 'ALLOW_NEGATIVE';
    message: string;
    currentStock?: number;
    minStock?: number;
}

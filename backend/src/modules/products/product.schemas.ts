import { z } from 'zod';

export const createProductSchema = z.object({
    name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').max(200),
    brand: z.string().optional().nullable(),
    category: z.string().min(1, 'Categoria é obrigatória'),
    sku: z.string().optional().nullable(),
    barcode: z.string().optional().nullable(),
    description: z.string().optional().nullable(),
    photos: z.array(z.string()).optional().default([]), // Expected to be array of URLs after upload
    costPrice: z.number().int().min(0).max(99999999999).default(0), // EM CENTAVOS — protection-in-depth
    salePrice: z.number().int().min(0).max(99999999999).default(0), // EM CENTAVOS — protection-in-depth
    stock: z.number().int().min(0).max(99999999).default(0), // protection-in-depth
    minStock: z.number().int().min(0).max(99999999).default(0), // protection-in-depth
    location: z.string().optional().nullable(),
    supplierId: z.string().optional().nullable(),
    warrantyDays: z.number().int().min(0).max(3650).default(0), // máx 10 anos
    isSerialized: z.boolean().default(false),
    sellInPdv: z.boolean().default(true),
    useInOs: z.boolean().default(true),
    showOnline: z.boolean().default(false),
    allowNegative: z.boolean().default(false),
    isOnDemand: z.boolean().default(false),
});

export const updateProductSchema = createProductSchema.partial();

export const listProductsSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(1000).default(20),
    search: z.string().optional(),
    category: z.string().optional(),
    brand: z.string().optional(),
    status: z.enum(['all', 'in_stock', 'low_stock', 'out_of_stock']).optional().default('all'),
    sortBy: z.enum(['name', 'stock', 'salePrice', 'createdAt']).optional().default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
    onlyAvailable: z.preprocess((val) => val === 'true' || val === true, z.boolean()).optional(),
});

export const stockEntrySchema = z.object({
    quantity: z.number().int().min(1).max(99999, 'Quantidade excede limite seguro'),
    costPrice: z.number().int().min(0).max(99999999999, 'Custo unitário excede limite seguro').optional(),
    reason: z.string().max(500).optional().nullable(),
    supplierId: z.string().max(100).optional().nullable(),
    referenceId: z.string().max(100).optional().nullable(),
    idempotencyKey: z.string().min(1).max(100).optional(), // Previne entrada duplicada por retry/clique
});

export const listMovementsSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    productId: z.string().optional(),
    type: z.enum(['ENTRY', 'EXIT', 'SALE', 'OS', 'WARRANTY_CLAIM', 'ADJUSTMENT']).optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ListProductsInput = z.infer<typeof listProductsSchema>;
export type StockEntryInput = z.infer<typeof stockEntrySchema>;
export type ListMovementsInput = z.infer<typeof listMovementsSchema>;

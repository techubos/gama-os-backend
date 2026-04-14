import { z } from 'zod';

const saleItemSchema = z.object({
    productId: z.string().min(1),
    quantity: z.number().int().min(1).max(9999), // protection-in-depth
    unitPrice: z.number().int().min(0).max(99999999999), // em centavos — protection-in-depth
    discount: z.number().min(0).max(100).default(0), // em PORCENTAGEM
    isOnDemand: z.boolean().default(false),
    name: z.string().optional(),
    deviceUnitId: z.string().optional(), // ID do aparelho (DeviceUnit) quando é venda de dispositivo
});

const salePaymentSchema = z.object({
    method: z.enum([
        'CASH',
        'PIX',
        'CREDIT_CARD',
        'DEBIT_CARD',
        'BANK_TRANSFER',
        'VOUCHER',
        'INTERNAL_CREDIT',
        'INSTALLMENT',
        'OTHER',
    ]),
    amount: z.number().int().min(0).max(99999999999), // em centavos — protection-in-depth
    installments: z.number().int().min(1).max(48).default(1), // máx 48x = 4 anos
    machineId: z.string().optional(), // Obrigatório se for cartão
    passFee: z.boolean().default(false), // Se true, o cliente paga a taxa (valor aumenta)
});

const tradeInSchema = z.object({
    deviceBrand: z.string(),
    deviceModel: z.string(),
    deviceImei: z.string().optional(),
    value: z.number().int().min(1).max(99999999999), // Valor de crédito dado ao cliente (em centavos)
});

export const createSaleSchema = z.object({
    clientId: z.string().cuid().optional().nullable(),
    sellerId: z.string().cuid(),
    items: z.array(saleItemSchema).max(100, 'Máximo de 100 itens por venda').default([]),
    payments: z.array(salePaymentSchema).min(1, 'A venda deve ter pelo menos uma forma de pagamento'),
    discount: z.number().min(0).max(100).default(0), // Desconto global da venda em porcentagem
    tradeIn: tradeInSchema.optional().nullable(),
    notes: z.string().optional().nullable(),
    saleType: z.enum(['PDV', 'DEVICE', 'MIXED']).optional(),
    // ⚠️ SEGURANÇA: Idempotency key OBRIGATÓRIO para prevenir double-click = 2 vendas
    // O frontend DEVE gerar um UUID antes de cada requisição de venda
    idempotencyKey: z.string().min(1, 'Idempotency key é obrigatório para evitar vendas duplicadas'),
});

export const listSalesSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    startDate: z.string().optional(), // ISO format
    endDate: z.string().optional(),
    status: z.enum(['COMPLETED', 'CANCELLED', 'REFUNDED', 'all']).optional().default('all'),
    sellerId: z.string().cuid().optional(),
    type: z.enum(['PDV', 'DEVICE', 'MIXED']).optional(),
    search: z.string().optional(),
    sortBy: z.enum(['createdAt', 'netAmount', 'number']).optional().default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
    paymentMethod: z.enum([
        'CASH',
        'PIX',
        'CREDIT_CARD',
        'DEBIT_CARD',
        'BANK_TRANSFER',
        'VOUCHER',
        'INTERNAL_CREDIT',
        'INSTALLMENT',
        'OTHER',
    ]).optional(),
    minAmount: z.coerce.number().int().min(0).optional(),
    maxAmount: z.coerce.number().int().min(0).optional(),
});

export const exportSalesSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(500).default(200),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    status: z.enum(['COMPLETED', 'CANCELLED', 'REFUNDED', 'all']).optional().default('all'),
    sellerId: z.string().cuid().optional(),
    type: z.enum(['PDV', 'DEVICE', 'MIXED']).optional(),
    search: z.string().optional(),
    sortBy: z.enum(['createdAt', 'netAmount', 'number']).optional().default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
    paymentMethod: z.enum([
        'CASH',
        'PIX',
        'CREDIT_CARD',
        'DEBIT_CARD',
        'BANK_TRANSFER',
        'VOUCHER',
        'INTERNAL_CREDIT',
        'INSTALLMENT',
        'OTHER',
    ]).optional(),
    minAmount: z.coerce.number().int().min(0).optional(),
    maxAmount: z.coerce.number().int().min(0).optional(),
    ids: z.string().optional(), // comma-separated
});

export const calculateSaleSchema = z.object({
    items: z.array(saleItemSchema).max(100, 'Máximo de 100 itens por venda').default([]),
    payments: z.array(salePaymentSchema).default([]),
    discount: z.number().min(0).max(100).default(0), // em PORCENTAGEM
    discountValue: z.number().int().min(0).optional(), // em CENTAVOS
    tradeIn: tradeInSchema.optional().nullable(),
    includeFees: z.boolean().default(true),
    sellerId: z.string().optional(),
});

export type CreateSaleInput = z.infer<typeof createSaleSchema>;
export type ListSalesInput = z.infer<typeof listSalesSchema>;
export type CalculateSaleInput = z.infer<typeof calculateSaleSchema>;
export type ExportSalesInput = z.infer<typeof exportSalesSchema>;

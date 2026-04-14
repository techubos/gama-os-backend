import { z } from 'zod';

export const pdvItemSchema = z.object({
    productId: z.string().min(1),
    quantity: z.number().int().min(1).max(9999), // ✅ int + max — antes era apenas positive()
    unitPrice: z.number().int().min(0).max(99999999999), // protection-in-depth
    discount: z.number().min(0).max(100).default(0),
    name: z.string().optional(),
    isOnDemand: z.boolean().default(false),
});

export const pdvPaymentSchema = z.object({
    method: z.enum(['CASH', 'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'VOUCHER', 'INTERNAL_CREDIT', 'INSTALLMENT', 'OTHER']),
    amount: z.number().int().min(0).max(99999999999), // protection-in-depth
    installments: z.number().int().min(1).max(48).default(1),
    machineId: z.string().optional(),
    passFee: z.boolean().default(false),
});

export const pdvTradeInSchema = z.object({
    deviceBrand: z.string(),
    deviceModel: z.string(),
    deviceImei: z.string().optional(),
    value: z.number().int().min(1).max(99999999999),
});

export const pdvCalculateSchema = z.object({
    items: z.array(pdvItemSchema).max(100, 'Máximo de 100 itens').default([]),
    payments: z.array(pdvPaymentSchema).max(20, 'Máximo de 20 pagamentos').default([]),
    discount: z.number().min(0).max(100).default(0),
    tradeIn: pdvTradeInSchema.optional().nullable(),
    sellerId: z.string().optional().nullable(),
});

export type PdvCalculateInput = z.infer<typeof pdvCalculateSchema>;

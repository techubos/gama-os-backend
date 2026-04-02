import { z } from 'zod';

export const pdvItemSchema = z.object({
    productId: z.string().min(1),
    quantity: z.number().positive(),
    unitPrice: z.number().int().min(0),
    discount: z.number().min(0).max(100).default(0),
    name: z.string().optional(),
    isOnDemand: z.boolean().default(false),
});

export const pdvPaymentSchema = z.object({
    method: z.enum(['CASH', 'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'VOUCHER', 'INTERNAL_CREDIT', 'INSTALLMENT', 'OTHER']),
    amount: z.number().int().min(0),
    installments: z.number().int().min(1).default(1),
    machineId: z.string().optional(),
    passFee: z.boolean().default(false),
});

export const pdvTradeInSchema = z.object({
    deviceBrand: z.string(),
    deviceModel: z.string(),
    deviceImei: z.string().optional(),
    value: z.number().int().min(1),
});

export const pdvCalculateSchema = z.object({
    items: z.array(pdvItemSchema).default([]),
    payments: z.array(pdvPaymentSchema).default([]),
    discount: z.number().min(0).max(100).default(0),
    tradeIn: pdvTradeInSchema.optional().nullable(),
    sellerId: z.string().optional().nullable(),
});

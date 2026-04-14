import { z } from 'zod';

const paymentSchema = z.object({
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
    amount: z.number().int().min(0).max(99999999999), // centavos — protection-in-depth
    installments: z.number().int().min(1).max(48).default(1),
    machineId: z.string().optional(),
    passFee: z.boolean().default(false),
});

const tradeInSchema = z.object({
    deviceBrand: z.string().max(100),
    deviceModel: z.string().max(100),
    deviceImei: z.string().max(20).optional(),
    value: z.number().int().min(1).max(99999999999), // centavos
});

export const createDeviceSaleSchema = z.object({
    deviceUnitId: z.string().min(1),
    clientId: z.string().cuid().optional().nullable(),
    salePrice: z.number().int().min(0).max(99999999999).optional(), // centavos
    discount: z.number().min(0).max(100).default(0),
    payments: z.array(paymentSchema).min(1, 'A venda deve ter pelo menos uma forma de pagamento').max(20, 'Máximo de 20 formas de pagamento por venda'),
    tradeIn: tradeInSchema.optional().nullable(),
    notes: z.string().max(1000).optional().nullable(),
});

export type CreateDeviceSaleInput = z.infer<typeof createDeviceSaleSchema>;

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
    amount: z.number().int().min(0), // centavos
    installments: z.number().int().min(1).default(1),
    machineId: z.string().optional(),
    passFee: z.boolean().default(false),
});

const tradeInSchema = z.object({
    deviceBrand: z.string(),
    deviceModel: z.string(),
    deviceImei: z.string().optional(),
    value: z.number().int().min(1),
});

export const createDeviceSaleSchema = z.object({
    deviceUnitId: z.string().min(1),
    clientId: z.string().cuid().optional().nullable(),
    salePrice: z.number().int().min(0).optional(),
    discount: z.number().min(0).max(100).default(0),
    payments: z.array(paymentSchema).min(1, 'A venda deve ter pelo menos uma forma de pagamento'),
    tradeIn: tradeInSchema.optional().nullable(),
    notes: z.string().optional().nullable(),
});

export type CreateDeviceSaleInput = z.infer<typeof createDeviceSaleSchema>;

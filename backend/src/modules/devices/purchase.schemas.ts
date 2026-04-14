import { z } from 'zod';
import { deviceConditionSchema } from './device.schemas.js';

export const createPurchaseSchema = z.object({
    brand: z.string().min(1).max(100),
    model: z.string().min(1).max(100),
    color: z.string().max(50).optional().nullable(),
    storage: z.string().max(20).optional().nullable(),
    imei: z.string().max(20).optional().nullable(),
    serialNumber: z.string().max(50).optional().nullable(),
    condition: deviceConditionSchema.optional().default('GOOD'),
    costPrice: z.number().int().min(0).max(99999999999),
    expectedSalePrice: z.number().int().min(0).max(99999999999),
    sellerName: z.string().min(1).max(200),
    sellerCpf: z.string().min(11).max(14),
    notes: z.string().max(1000).optional().nullable(),
});

export const listPurchasesSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
});

export type CreatePurchaseInput = z.infer<typeof createPurchaseSchema>;
export type ListPurchasesInput = z.infer<typeof listPurchasesSchema>;

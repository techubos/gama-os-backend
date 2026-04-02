import { z } from 'zod';
import { deviceConditionSchema } from './device.schemas.js';

export const createPurchaseSchema = z.object({
    brand: z.string().min(1),
    model: z.string().min(1),
    color: z.string().optional().nullable(),
    storage: z.string().optional().nullable(),
    imei: z.string().optional().nullable(),
    serialNumber: z.string().optional().nullable(),
    condition: deviceConditionSchema.optional().default('GOOD'),
    costPrice: z.number().int().min(0),
    expectedSalePrice: z.number().int().min(0),
    sellerName: z.string().min(1),
    sellerCpf: z.string().min(11),
    notes: z.string().optional().nullable(),
});

export const listPurchasesSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
});

export type CreatePurchaseInput = z.infer<typeof createPurchaseSchema>;
export type ListPurchasesInput = z.infer<typeof listPurchasesSchema>;

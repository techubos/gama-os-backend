import { z } from 'zod';
import { deviceConditionSchema } from './device.schemas.js';

export const createTradeInSchema = z.object({
    clientId: z.string().cuid().optional().nullable(),
    brand: z.string().min(1).max(100),
    model: z.string().min(1).max(100),
    color: z.string().max(50).optional().nullable(),
    storage: z.string().max(20).optional().nullable(),
    imei: z.string().max(20).optional().nullable(),
    serialNumber: z.string().max(50).optional().nullable(),
    condition: deviceConditionSchema.optional().default('GOOD'),
    creditValue: z.number().int().min(0).max(99999999999),
    notes: z.string().max(1000).optional().nullable(),
});

export const listTradeInsSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
});

export type CreateTradeInInput = z.infer<typeof createTradeInSchema>;
export type ListTradeInsInput = z.infer<typeof listTradeInsSchema>;

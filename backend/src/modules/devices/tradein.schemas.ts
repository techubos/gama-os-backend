import { z } from 'zod';
import { deviceConditionSchema } from './device.schemas.js';

export const createTradeInSchema = z.object({
    clientId: z.string().cuid().optional().nullable(),
    brand: z.string().min(1),
    model: z.string().min(1),
    color: z.string().optional().nullable(),
    storage: z.string().optional().nullable(),
    imei: z.string().optional().nullable(),
    serialNumber: z.string().optional().nullable(),
    condition: deviceConditionSchema.optional().default('GOOD'),
    creditValue: z.number().int().min(0),
    notes: z.string().optional().nullable(),
});

export const listTradeInsSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
});

export type CreateTradeInInput = z.infer<typeof createTradeInSchema>;
export type ListTradeInsInput = z.infer<typeof listTradeInsSchema>;

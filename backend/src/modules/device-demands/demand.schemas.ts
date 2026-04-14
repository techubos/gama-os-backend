import { z } from 'zod';

export const demandStatusSchema = z.enum(['OPEN', 'ORDERED', 'ARRIVED', 'CLOSED', 'CANCELLED']);

export const createDemandSchema = z.object({
    clientId: z.string().cuid().optional().nullable(),
    brand: z.string().min(1),
    model: z.string().min(1),
    color: z.string().optional().nullable(),
    storage: z.string().optional().nullable(),
    desiredPrice: z.number().int().min(0).max(99999999999).optional(),
    maxPrice: z.number().int().min(0).max(99999999999).optional(),
    notes: z.string().optional().nullable(),
});

export const updateDemandSchema = z.object({
    status: demandStatusSchema.optional(),
    notes: z.string().optional().nullable(),
});

export const listDemandsSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: demandStatusSchema.optional(),
    search: z.string().optional(),
});

export type CreateDemandInput = z.infer<typeof createDemandSchema>;
export type UpdateDemandInput = z.infer<typeof updateDemandSchema>;
export type ListDemandsInput = z.infer<typeof listDemandsSchema>;

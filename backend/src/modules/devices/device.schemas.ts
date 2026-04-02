import { z } from 'zod';

export const deviceConditionSchema = z.enum(['NEW', 'EXCELLENT', 'GOOD', 'FAIR', 'POOR']);
export const deviceStatusSchema = z.enum(['AVAILABLE', 'RESERVED', 'SOLD', 'TRADE_IN', 'ON_DEMAND', 'RETURNED']);

export const createDeviceSchema = z.object({
    productId: z.string().cuid().optional().nullable(),
    brand: z.string().min(1),
    model: z.string().min(1),
    color: z.string().optional().nullable(),
    storage: z.string().optional().nullable(),
    imei: z.string().optional().nullable(),
    serialNumber: z.string().optional().nullable(),
    photos: z.array(z.string()).optional(),
    condition: deviceConditionSchema.optional().default('GOOD'),
    status: deviceStatusSchema.optional().default('AVAILABLE'),
    costPrice: z.number().int().min(0).default(0),
    salePrice: z.number().int().min(0).default(0),
    supplierId: z.string().optional().nullable(),
    notes: z.string().optional().nullable()
});

export const updateDeviceSchema = createDeviceSchema.partial();

export const listDevicesSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: deviceStatusSchema.optional(),
    search: z.string().optional(),
    brand: z.string().optional(),
    model: z.string().optional(),
    imei: z.string().optional(),
});

export type CreateDeviceInput = z.infer<typeof createDeviceSchema>;
export type UpdateDeviceInput = z.infer<typeof updateDeviceSchema>;
export type ListDevicesInput = z.infer<typeof listDevicesSchema>;

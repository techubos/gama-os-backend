import { z } from 'zod';
import { WarrantyType, WarrantyStatus } from '@prisma/client';

export const createWarrantySchema = z.object({
    body: z.object({
        type: z.nativeEnum(WarrantyType),
        clientId: z.string().min(1),
        serviceOrderId: z.string().optional().nullable(),
        saleId: z.string().optional().nullable(),
        productId: z.string().optional().nullable(),
        description: z.string().min(1).max(500),
        endDate: z.string().datetime('A data de fim deve ser válida'),
        notes: z.string().max(1000).optional().nullable(),
    }).refine((data) => {
        if (data.type === 'SERVICE' && !data.serviceOrderId) return false;
        if (data.type === 'PRODUCT' && !data.productId) return false;
        if (data.type === 'DEVICE' && !data.saleId) return false;
        return true;
    }, {
        message: 'A referência correta deve ser fornecida para o tipo de garantia (serviceOrderId, productId, ou saleId)',
        path: ['type'],
    }),
});

export const updateWarrantyStatusSchema = z.object({
    params: z.object({
        id: z.string().min(1),
    }),
    body: z.object({
        status: z.nativeEnum(WarrantyStatus),
        notes: z.string().optional().nullable(),
    }),
});

export const claimWarrantySchema = z.object({
    params: z.object({
        id: z.string().min(1),
    }),
    body: z.object({
        reason: z.string().min(1).max(500),
        cost: z.number().int().min(0).max(99999999999).default(0), // em centavos
        technicianId: z.string().optional().nullable(),
        resolution: z.string().max(1000).optional().nullable(),
        photos: z.array(z.string()).max(20).optional().default([]),
    }),
});

export const listWarrantiesSchema = z.object({
    query: z.object({
        status: z.preprocess((val) => val === '' ? undefined : val, z.nativeEnum(WarrantyStatus).optional()),
        type: z.preprocess((val) => val === '' ? undefined : val, z.nativeEnum(WarrantyType).optional()),
        clientId: z.preprocess((val) => val === '' ? undefined : val, z.string().optional()),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        search: z.string().optional(),
        page: z.preprocess((val) => val === '' ? undefined : val, z.string().regex(/^\d+$/).transform(Number).optional().default('1')),
        limit: z.preprocess((val) => val === '' ? undefined : val, z.string().regex(/^\d+$/).transform(Number).optional().default('10')),
    }),
});

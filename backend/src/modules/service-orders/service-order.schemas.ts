import { z } from 'zod';
import { OSStatus } from '@prisma/client';

export const createServiceOrderSchema = z.object({
    clientId: z.string().min(1, 'Client ID is required'),
    technicianId: z.string().optional(),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT', 'EXPRESS']).default('NORMAL'),
    // Aparelho
    deviceBrand: z.string().optional(),
    deviceModel: z.string().optional(),
    deviceImei: z.string().optional(),
    deviceColor: z.string().optional(),
    deviceStorage: z.string().optional(),
    devicePassword: z.boolean().default(false),
    deviceCondition: z.string().optional(),
    deviceSerialNumber: z.string().optional(),
    accessories: z.array(z.string()).optional(),
    unlockPattern: z.string().optional(),
    // Defeito
    reportedIssue: z.string().optional(),
    // Checklist (array de {item, status})
    checklist: z.array(z.object({
        item: z.string(),
        status: z.enum(['ok', 'nok', 'na']),
    })).optional(),
    // Serviços individuais
    serviceItems: z.array(z.object({
        name: z.string(),
        price: z.number().int().min(0),
        costPrice: z.number().int().min(0).default(0),
        warrantyDays: z.number().int().min(0).default(0),
        productId: z.string().optional(),
        quantity: z.number().int().min(1).default(1),
    })).optional(),
    // Valores em CENTAVOS — protection-in-depth
    laborCost: z.number().int().min(0).max(99999999999).default(0),
    partsCost: z.number().int().min(0).max(99999999999).default(0),
    discount: z.number().int().min(0).max(99999999999).default(0),
    additionalCost: z.number().int().min(0).max(99999999999).default(0),
    // Garantia
    warrantyDays: z.number().int().min(0).default(90),
    // Notas
    internalNotes: z.string().optional(),
    estimatedDate: z.string().optional(),
});

export const calculateServiceOrderSchema = z.object({
    serviceItems: z.array(z.object({
        name: z.string(),
        price: z.number().int().min(0),
        costPrice: z.number().int().min(0).default(0),
        productId: z.string().optional(),
        quantity: z.number().int().min(1).default(1),
    })),
    laborCost: z.number().int().min(0).default(0),
    partsCost: z.number().int().min(0).default(0),
    discount: z.number().int().min(0).default(0), // Valor em centavos
    additionalCost: z.number().int().min(0).default(0),
    technicianId: z.string().optional(),
});

export const updateServiceOrderSchema = z.object({
    technicianId: z.string().optional(),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT', 'EXPRESS']).optional(),
    deviceBrand: z.string().optional(),
    deviceModel: z.string().optional(),
    deviceImei: z.string().optional(),
    deviceColor: z.string().optional(),
    deviceStorage: z.string().optional(),
    devicePassword: z.boolean().optional(),
    deviceCondition: z.string().optional(),
    deviceSerialNumber: z.string().optional(),
    accessories: z.array(z.string()).optional(),
    unlockPattern: z.string().optional(),
    reportedIssue: z.string().optional(),
    diagnosis: z.string().optional(),
    solution: z.string().optional(),
    checklist: z.array(z.object({
        item: z.string(),
        status: z.enum(['ok', 'nok', 'na']),
    })).optional(),
    laborCost: z.number().int().min(0).max(99999999999).optional(),
    partsCost: z.number().int().min(0).max(99999999999).optional(),
    discount: z.number().int().min(0).max(99999999999).optional(),
    additionalCost: z.number().int().min(0).max(99999999999).optional(),
    warrantyDays: z.number().int().min(0).optional(),
    internalNotes: z.string().optional(),
    estimatedDate: z.string().optional(),
    serviceItems: z.object({
        create: z.array(z.object({
            name: z.string(),
            price: z.number().int().min(0),
            costPrice: z.number().int().min(0).default(0),
            warrantyDays: z.number().int().min(0).default(0),
            productId: z.string().optional(),
            quantity: z.number().int().min(1).default(1),
        })).optional(),
    }).optional(),
});

export const updateStatusSchema = z.object({
    status: z.enum([
        'OPEN', 'IN_ANALYSIS', 'WAITING_APPROVAL', 'IN_REPAIR',
        'WAITING_PART', 'QUALITY_CHECK', 'WAITING_PICKUP',
        'DELIVERED', 'CANCELLED',
    ]),
    notes: z.string().optional(),
});

export const updateKanbanSchema = z.object({
    status: z.nativeEnum(OSStatus, { required_error: 'Status é obrigatório' }),
    technicianId: z.string().cuid('ID do técnico inválido').optional(),
});

// ============================
// SCHEMAS DE PAGAMENTO
// ============================
export const createPaymentSchema = z.object({
    amount: z.number().int().min(1).max(99999999999, 'Amount exceeds safe limit'),
    method: z.enum(['CASH', 'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'INSTALLMENT', 'OTHER']),
    installments: z.number().int().min(1).default(1),
    machineId: z.string().cuid('ID da máquina inválido').optional(),
    reference: z.string().optional(),
    notes: z.string().optional(),
    // Idempotência: chave única por loja para evitar duplicação por retry/clique duplo
    idempotencyKey: z.string().optional(),
});

export const listServiceOrdersSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    status: z.string().optional(),
    technicianId: z.string().optional(),
    paymentStatus: z.string().optional(),
    sortBy: z.enum(['osNumber', 'createdAt', 'updatedAt', 'totalAmount']).optional().default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

export const calculatePaymentSchema = z.object({
    method: z.enum(['CASH', 'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'INSTALLMENT', 'OTHER']),
    amount: z.number().int().min(1).max(99999999999),
    installments: z.number().int().min(1).max(48).default(1),
    machineId: z.string().cuid('ID da máquina inválido').optional(), // Se fornecido, usa taxa real da máquina
    isRepasse: z.boolean().default(false),
});

export type CreateServiceOrderInput = z.infer<typeof createServiceOrderSchema>;
export type CalculateServiceOrderInput = z.infer<typeof calculateServiceOrderSchema>;
export type CalculatePaymentInput = z.infer<typeof calculatePaymentSchema>;
export type UpdateServiceOrderInput = z.infer<typeof updateServiceOrderSchema> & {
    serviceItems?: {
        create?: Array<{
            name: string;
            price: number;
            costPrice?: number;
            warrantyDays?: number;
            productId?: string;
            quantity?: number;
        }>;
        deleteMany?: Record<string, any>;
    }
};
export type UpdateStatusInput = z.infer<typeof updateStatusSchema>;
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type ListServiceOrdersInput = z.infer<typeof listServiceOrdersSchema>;

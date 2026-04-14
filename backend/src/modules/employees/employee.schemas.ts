import { z } from 'zod';
import { UserRole, CommissionType, CommissionBase } from '@prisma/client';

// Helper para validar datas ISO
const dateStringSchema = z.string().refine(val => !isNaN(Date.parse(val)) && /^\d{4}-\d{2}-\d{2}$/.test(val), {
    message: 'Data deve estar no formato YYYY-MM-DD'
});

export const commissionRuleSchema = z.object({
    id: z.string().optional(),
    module: z.string().min(1, 'Módulo é obrigatório').max(100),
    type: z.nativeEnum(CommissionType).default('PERCENTAGE'),
    base: z.nativeEnum(CommissionBase).default('GROSS'),
    value: z.number().nonnegative().max(500, 'Comissão não pode exceder 500%'),
    isActive: z.boolean().optional().default(true),
});

export const createEmployeeSchema = z.object({
    name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres').max(200),
    email: z.string().email('Email inválido').max(200),
    password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres').max(100).optional(),
    // SECURITY: role e permissions sao definidos pelo ADMIN no server-side, nunca pelo payload
    // role: REMOVIDO para prevnir privilege escalation — sempre default SELLER
    // permissions: REMOVIDO para prevnir privilege escalation

    // Novos campos
    cpf: z.string().max(20).optional().nullable(),
    phone: z.string().max(20).optional().nullable(),
    hiringDate: dateStringSchema.optional().nullable(),
    photo: z.string().url().max(500).optional().nullable(),
    baseSalary: z.number().nonnegative().max(99999999999).optional().nullable(),

    // Suporte a múltiplas regras (Premium)
    commissionRules: z.array(commissionRuleSchema.extend({ id: z.string().optional() })).max(50).optional().default([]),

    maxDiscount: z.number().min(0).max(100).optional().nullable(),
});

// Separate schema for updates - does NOT include role/permissions to prevent privilege escalation
export const updateEmployeeSchema = z.object({
    name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres').max(200).optional(),
    email: z.string().email('Email inválido').max(200).optional(),
    password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres').max(100).optional(),

    // Novos campos
    cpf: z.string().max(20).optional().nullable(),
    phone: z.string().max(20).optional().nullable(),
    hiringDate: dateStringSchema.optional().nullable(),
    photo: z.string().url().max(500).optional().nullable(),
    baseSalary: z.number().nonnegative().max(99999999999).optional().nullable(),

    // Suporte a múltiplas regras (Premium)
    commissionRules: z.array(commissionRuleSchema.extend({ id: z.string().optional() })).max(50).optional().default([]),

    maxDiscount: z.number().min(0).max(100).optional().nullable(),

    isActive: z.boolean().optional(),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
export type CommissionRuleInput = z.infer<typeof commissionRuleSchema>;

// Commission rule operation schemas
export const createCommissionRuleSchema = z.object({
    module: z.string().min(1, 'Módulo é obrigatório'),
    type: z.nativeEnum(CommissionType).default('PERCENTAGE'),
    base: z.nativeEnum(CommissionBase).default('GROSS'),
    value: z.number().nonnegative().max(500, 'Comissão não pode exceder 500%'),
    isActive: z.boolean().optional().default(true),
});

export const updateCommissionRuleSchema = z.object({
    module: z.string().optional(),
    type: z.nativeEnum(CommissionType).optional(),
    base: z.nativeEnum(CommissionBase).optional(),
    value: z.number().nonnegative().max(500, 'Comissão não pode exceder 500%').optional(),
    isActive: z.boolean().optional(),
});

export const listEmployeesSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    search: z.string().optional(),
    status: z.enum(['active', 'inactive', 'all']).optional().default('all'),
    sortBy: z.enum(['name', 'createdAt']).optional().default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

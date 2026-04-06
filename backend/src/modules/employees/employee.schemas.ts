import { z } from 'zod';
import { UserRole, CommissionType, CommissionBase } from '@prisma/client';

export const commissionRuleSchema = z.object({
    id: z.string().optional(),
    module: z.string(), // 'os', 'pdv', 'product', 'service', etc
    type: z.nativeEnum(CommissionType).default('PERCENTAGE'),
    base: z.nativeEnum(CommissionBase).default('GROSS'),
    value: z.number().nonnegative(),
    isActive: z.boolean().optional().default(true),
});

export const createEmployeeSchema = z.object({
    name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres'),
    email: z.string().email('Email inválido'),
    password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres').optional(),
    role: z.nativeEnum(UserRole).default('SELLER'),
    permissions: z.array(z.string()).optional().default([]),

    // Novos campos
    cpf: z.string().optional().nullable(),
    phone: z.string().optional().nullable(),
    hiringDate: z.string().optional().nullable(),
    photo: z.string().optional().nullable(),
    baseSalary: z.number().nonnegative().optional().nullable(),

    // Suporte a múltiplas regras (Premium)
    commissionRules: z.array(commissionRuleSchema).optional().default([]),

    maxDiscount: z.number().min(0).max(100).optional().nullable(),
});

// Separate schema for updates - does NOT include role/permissions to prevent privilege escalation
export const updateEmployeeSchema = z.object({
    name: z.string().min(3, 'Nome deve ter no mínimo 3 caracteres').optional(),
    email: z.string().email('Email inválido').optional(),
    password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres').optional(),

    // Novos campos
    cpf: z.string().optional().nullable(),
    phone: z.string().optional().nullable(),
    hiringDate: z.string().optional().nullable(),
    photo: z.string().optional().nullable(),
    baseSalary: z.number().nonnegative().optional().nullable(),

    // Suporte a múltiplas regras (Premium)
    commissionRules: z.array(commissionRuleSchema).optional().default([]),

    maxDiscount: z.number().min(0).max(100).optional().nullable(),

    isActive: z.boolean().optional(),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
export type CommissionRuleInput = z.infer<typeof commissionRuleSchema>;

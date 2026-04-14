import { z } from 'zod';

export const createTeamSchema = z.object({
    name: z.string().min(1, 'Nome é obrigatório').max(100),
    leaderId: z.string().optional(),
});

export const updateTeamSchema = z.object({
    name: z.string().min(1).max(100).optional(),
    leaderId: z.string().optional().nullable(),
    isActive: z.boolean().optional(),
});

export const addMemberSchema = z.object({
    userId: z.string().min(1, 'userId é obrigatório'),
});

export const teamMemberParamsSchema = z.object({
    id: z.string().min(1),
    userId: z.string().min(1),
});

export const rankingQuerySchema = z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/, 'Mês deve estar no formato YYYY-MM'),
});

export const teamIdParamSchema = z.object({
    id: z.string().min(1),
});

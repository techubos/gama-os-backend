import { z } from 'zod';
import { GoalType, GoalPeriod } from '@prisma/client';

// Helper para validar datas ISO
const dateStringSchema = z.string().refine(val => !isNaN(Date.parse(val)) && /^\d{4}-\d{2}-\d{2}$/.test(val), {
    message: 'Data deve estar no formato YYYY-MM-DD'
});

export const createGoalSchema = z.object({
    userId: z.string().optional(), // Null for store-level goal
    type: z.nativeEnum(GoalType),
    period: z.nativeEnum(GoalPeriod),
    target: z.number().positive('Meta deve ser maior que zero').max(99999999999, 'Meta excede limite máximo'),
    startDate: dateStringSchema,
    endDate: dateStringSchema,
    rewardAmount: z.number().int().min(0, 'O prêmio base não pode ser negativo').max(99999999999).optional().default(0),
    rewardTiers: z.array(
        z.object({
            threshold: z.number().int().min(101, 'A faixa de escalonamento deve ser maior que 100% (ex: 110)'),
            rewardAmount: z.number().int().min(0, 'O valor do prêmio escalonado não pode ser negativo').max(99999999999)
        })
    )
    .optional()
    .refine((tiers) => {
        if (!tiers) return true;
        const thresholds = tiers.map(t => t.threshold);
        return new Set(thresholds).size === thresholds.length;
    }, 'Não podem haver faixas de atingimento duplicadas')
    .transform((tiers) => {
        if (!tiers) return undefined;
        // Ordena DESCENDENTE forçadamente (maior threshold primeiro)
        return [...tiers].sort((a, b) => b.threshold - a.threshold);
    }),
});

export const updateGoalSchema = createGoalSchema.extend({
    isActive: z.boolean().optional(),
}).partial();

export const simulateGoalSchema = z.object({
    lucro: z.number().positive().max(99999999999),
    margem: z.number().positive().max(100),
    ticket: z.number().positive().max(99999999999),
    dias: z.number().int().positive().max(366),
});

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
export type SimulateGoalInput = z.infer<typeof simulateGoalSchema>;

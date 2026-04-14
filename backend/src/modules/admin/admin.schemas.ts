import { z } from 'zod';
import { TrialStatus } from '../../types/trial.js';

export const listLeadsQuerySchema = z.object({
    status: z.nativeEnum(TrialStatus).optional(),
    businessType: z.string().optional(),
    state: z.string().optional(),
    channel: z.string().optional(),
    coupon: z.string().optional(),
    dateFrom: z.string().optional(),
    dateTo: z.string().optional(),
    page: z.string().optional(),
    limit: z.string().optional(),
});

export const leadIdParamSchema = z.object({
    id: z.string().min(1, 'ID do lead é obrigatório'),
});

export const extendTrialSchema = z.object({
    days: z.number().int().positive('Dias deve ser um número positivo'),
    reason: z.string().min(1, 'Motivo é obrigatório').max(255),
});

export const grantPlanSchema = z.object({
    planType: z.enum(['ESSENCIAL', 'ESCALA', 'IMPERIO'], { errorMap: () => ({ message: 'planType deve ser um dos: ESSENCIAL, ESCALA, IMPERIO' }) }),
    months: z.number().int().positive('Meses deve ser um número positivo'),
    reason: z.string().min(1).max(255),
});

export const updateVipSchema = z.object({
    isVip: z.boolean({ message: 'isVip deve ser true ou false' }),
});

export const updateNotesSchema = z.object({
    notes: z.string().max(10000, 'Notas muito longas (máximo 10000 caracteres)'),
});

export const sendWhatsAppSchema = z.object({
    message: z.string().min(1, 'Mensagem é obrigatória').max(1000),
});

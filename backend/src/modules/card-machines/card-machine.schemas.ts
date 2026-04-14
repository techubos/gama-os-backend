import { z } from 'zod';

// Helper para validar datas ISO
const dateStringSchema = z.string().refine(val => !isNaN(Date.parse(val)) && /^\d{4}-\d{2}-\d{2}$/.test(val), {
    message: 'Data deve estar no formato YYYY-MM-DD'
});

export const createCardMachineSchema = z.object({
    name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').max(100),
    operator: z.string().min(2, 'Operadora é obrigatória'),
    maxInstallments: z.number().int().min(1).max(24).default(12),
    hasAutoAdvance: z.boolean().default(false),
    receiveDays: z.number().int().min(0).default(30),
    // Fees em percentage: 0-100% (taxa máxima é 100%)
    debitFee: z.number().min(0).max(100, 'Taxa de débito não pode exceder 100%'),
    credit1xFee: z.number().min(0).max(100, 'Taxa de crédito não pode exceder 100%'),
    installmentFees: z.record(z.string(), z.number().min(0).max(100, 'Taxa de parcela não pode exceder 100%')).default({}),
    advanceFee: z.number().min(0).max(100, 'Taxa de antecipação não pode exceder 100%'),
    fixedFee: z.number().int().min(0).max(999999999, 'Taxa fixa muito alta'), // EM CENTAVOS, razoável
    isActive: z.boolean().default(true),
});

export const updateCardMachineSchema = createCardMachineSchema.partial();

export const simulateFeeSchema = z.object({
    machineId: z.string().cuid('ID da máquina inválido'),
    amount: z.number().int().min(1, 'Valor deve ser maior que zero'), // EM CENTAVOS
    method: z.enum(['CREDIT_CARD', 'DEBIT_CARD']),
    installments: z.number().int().min(1).max(24).default(1),
});

export const simulateVolumeSchema = z.object({
    volume: z.number().int().min(1, 'Volume deve ser maior que zero'), // EM CENTAVOS
    creditPercentage: z.number().min(0).max(100), // 0 a 100
    installments: z.number().int().min(1).max(24).default(1),
});

// Schema para conciliação (usa dates validados)
export const conciliationSchema = z.object({
    machineId: z.string().optional(), // Se vazio, retorna todas
    startDate: dateStringSchema,
    endDate: dateStringSchema,
    includeLegacy: z.boolean().default(false),
});

export type CreateCardMachineInput = z.infer<typeof createCardMachineSchema>;
export type UpdateCardMachineInput = z.infer<typeof updateCardMachineSchema>;
export type SimulateFeeInput = z.infer<typeof simulateFeeSchema>;
export type SimulateVolumeInput = z.infer<typeof simulateVolumeSchema>;
export type ConciliationInput = z.infer<typeof conciliationSchema>;

// Query validation schemas for ALTO fixes
export const machineStatsQuerySchema = z.object({
    startDate: dateStringSchema,
    endDate: dateStringSchema,
});

export const conciliationQuerySchema = z.object({
    machineId: z.string().optional(),
    startDate: dateStringSchema,
    endDate: dateStringSchema,
    includeLegacy: z.boolean().default(false),
});

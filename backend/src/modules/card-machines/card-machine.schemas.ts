import { z } from 'zod';

export const createCardMachineSchema = z.object({
    name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').max(100),
    operator: z.string().min(2, 'Operadora é obrigatória'),
    maxInstallments: z.number().int().min(1).max(24).default(12),
    hasAutoAdvance: z.boolean().default(false),
    receiveDays: z.number().int().min(0).default(30),
    debitFee: z.number().min(0).default(0), // Ex: 1.99 (%)
    credit1xFee: z.number().min(0).default(0), // Ex: 4.99 (%)
    installmentFees: z.record(z.string(), z.number()).default({}), // Ex: { "2": 5.99, "3": 6.99 }
    advanceFee: z.number().min(0).default(0),
    fixedFee: z.number().int().min(0).default(0), // EM CENTAVOS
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

// Schema para conciliação
export const conciliationSchema = z.object({
    machineId: z.string().optional(), // Se vazio, retorna todas
    startDate: z.string(), // "YYYY-MM-DD"
    endDate: z.string(), // "YYYY-MM-DD"
    includeLegacy: z.boolean().default(false),
});

export type CreateCardMachineInput = z.infer<typeof createCardMachineSchema>;
export type UpdateCardMachineInput = z.infer<typeof updateCardMachineSchema>;
export type SimulateFeeInput = z.infer<typeof simulateFeeSchema>;
export type SimulateVolumeInput = z.infer<typeof simulateVolumeSchema>;
export type ConciliationInput = z.infer<typeof conciliationSchema>;

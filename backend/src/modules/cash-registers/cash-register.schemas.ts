import { z } from 'zod';
import { MovementType, PaymentMethod } from '@prisma/client';

export const openCashRegisterSchema = z.object({
    openingBalance: z.number().int().min(0),
    openingNote: z.string().max(500).optional(),
});

export const closeCashRegisterSchema = z.object({
    countedBalance: z.number().int().min(0),
    closingNote: z.string().max(500).optional(),
    // Motivo obrigatório se diferença > R$ 1,00 (100 centavos)
    differenceReason: z.string().min(3).max(500).optional(),
});

export const addCashMovementSchema = z.object({
    type: z.nativeEnum(MovementType),
    amount: z.number().int().positive(),
    method: z.nativeEnum(PaymentMethod).optional(),
    // Motivo Obrigatório para sangria e suprimento
    reason: z.string().min(3, "Motivo é obrigatório (mínimo 3 caracteres)").max(500),
    referenceId: z.string().optional(),
});

export type OpenCashRegisterInput = z.infer<typeof openCashRegisterSchema>;
export type CloseCashRegisterInput = z.infer<typeof closeCashRegisterSchema>;
export type AddCashMovementInput = z.infer<typeof addCashMovementSchema>;

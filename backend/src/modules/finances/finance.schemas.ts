import { z } from 'zod';
import { AccountType, TransactionType, TransactionStatus, PaymentMethod } from '@prisma/client';

export const createBankAccountSchema = z.object({
    name: z.string().min(2).max(100),
    type: z.nativeEnum(AccountType),
    balance: z.number().int().optional().default(0),
});

export const createCostCenterSchema = z.object({
    name: z.string().min(2).max(100),
    description: z.string().max(255).optional(),
});

export const createTransactionCategorySchema = z.object({
    name: z.string().min(2).max(100),
    type: z.nativeEnum(TransactionType),
});

export const createFinancialTransactionSchema = z.object({
    accountId: z.string().optional().nullable(),
    categoryId: z.string().optional().nullable(),
    costCenterId: z.string().optional().nullable(),
    type: z.nativeEnum(TransactionType),
    status: z.nativeEnum(TransactionStatus).optional().default('PENDING'),
    description: z.string().min(3).max(255),
    amount: z.number().int().positive(),
    originalAmount: z.number().int().positive().optional(),
    dueDate: z.string().datetime(),
    paidDate: z.string().datetime().optional().nullable(),
    paymentMethod: z.nativeEnum(PaymentMethod).optional(),
    serviceOrderId: z.string().optional().nullable(),
    saleId: z.string().optional().nullable(),
    notes: z.string().max(500).optional().nullable(),
});

export const updateFinancialTransactionSchema = createFinancialTransactionSchema.partial();

export const payCommissionsSchema = z.object({
    commissionIds: z.array(z.string()).min(1, 'Selecione ao menos uma comissão para liquidar'),
    accountId: z.string({ required_error: 'Conta bancária é obrigatória para a quitação' }),
    costCenterId: z.string().optional().nullable(),
    categoryId: z.string().optional().nullable(),
    paymentDate: z.string().datetime().optional(), // opcional, default para now
});

export const cancelCommissionsSchema = z.object({
    commissionIds: z.array(z.string()).min(1, 'Selecione ao menos uma comissão para cancelar'),
    reason: z.string().min(5, 'Justificativa de estorno muito curta').max(255),
});


export type CreateBankAccountInput = z.infer<typeof createBankAccountSchema>;
export type CreateCostCenterInput = z.infer<typeof createCostCenterSchema>;
export type CreateTransactionCategoryInput = z.infer<typeof createTransactionCategorySchema>;
export type CreateFinancialTransactionInput = z.infer<typeof createFinancialTransactionSchema>;
export type UpdateFinancialTransactionInput = z.infer<typeof updateFinancialTransactionSchema>;

export type PayCommissionsInput = z.infer<typeof payCommissionsSchema>;
export type CancelCommissionsInput = z.infer<typeof cancelCommissionsSchema>;

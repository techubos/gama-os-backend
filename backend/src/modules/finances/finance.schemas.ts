import { z } from 'zod';
import { AccountType, TransactionType, TransactionStatus, PaymentMethod, ExpenseClassification } from '@prisma/client';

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
    classification: z.nativeEnum(ExpenseClassification).optional().default('OTHER'),
});

// Helper para validar datas ISO
const dateStringSchema = z.string().refine(val => !isNaN(Date.parse(val)) && /^\d{4}-\d{2}-\d{2}$/.test(val), {
    message: 'Data deve estar no formato YYYY-MM-DD'
});

export const createFinancialTransactionSchema = z.object({
    accountId: z.string().optional().nullable(),
    categoryId: z.string().optional().nullable(),
    costCenterId: z.string().optional().nullable(),
    type: z.nativeEnum(TransactionType),
    status: z.nativeEnum(TransactionStatus).optional().default('PENDING'),
    description: z.string().min(3).max(255),
    amount: z.number().int().positive('Valor deve ser positivo').max(99999999999, 'Valor excede limite máximo'),
    originalAmount: z.number().int().positive().max(99999999999).optional(),
    dueDate: dateStringSchema,
    paidDate: dateStringSchema.optional().nullable(),
    paymentMethod: z.nativeEnum(PaymentMethod).optional(),
    serviceOrderId: z.string().optional().nullable(),
    saleId: z.string().optional().nullable(),
    notes: z.string().max(500).optional().nullable(),
});

export const updateFinancialTransactionSchema = createFinancialTransactionSchema.partial();

export const payCommissionsSchema = z.object({
    commissionIds: z.array(z.string().min(1)).min(1, 'Selecione ao menos uma comissão para liquidar').max(500, 'Máximo de 500 comissões por lote'),
    accountId: z.string({ required_error: 'Conta bancária é obrigatória para a quitação' }),
    costCenterId: z.string().optional().nullable(),
    categoryId: z.string().optional().nullable(),
    paymentDate: dateStringSchema.optional(), // opcional, default para now
});

export const cancelCommissionsSchema = z.object({
    commissionIds: z.array(z.string().min(1)).min(1, 'Selecione ao menos uma comissão para cancelar').max(500),
    reason: z.string().min(5, 'Justificativa de estorno muito curta').max(255),
});

export const createAdjustmentSchema = z.object({
    description: z.string().min(3, 'Descrição obrigatória (mín. 3 caracteres)').max(255),
    amount: z.number().int().positive('Valor deve ser positivo').max(99999999999, 'Valor excede limite máximo'),
    type: z.nativeEnum(TransactionType),
    reason: z.string().min(5, 'Justificativa de ajuste obrigatória (mín. 5 caracteres)').max(255),
    accountId: z.string().optional().nullable(),
});


export type CreateBankAccountInput = z.infer<typeof createBankAccountSchema>;
export type CreateCostCenterInput = z.infer<typeof createCostCenterSchema>;
export type CreateTransactionCategoryInput = z.infer<typeof createTransactionCategorySchema>;
export type CreateFinancialTransactionInput = z.infer<typeof createFinancialTransactionSchema>;
export type UpdateFinancialTransactionInput = z.infer<typeof updateFinancialTransactionSchema>;

export type PayCommissionsInput = z.infer<typeof payCommissionsSchema>;
export type CancelCommissionsInput = z.infer<typeof cancelCommissionsSchema>;
export type CreateAdjustmentInput = z.infer<typeof createAdjustmentSchema>;

// Query validation schemas
export const listTransactionsQuerySchema = z.object({
    status: z.string().optional(),
    type: z.string().optional(),
    accountId: z.string().optional(),
    startDate: dateStringSchema.optional(),
    endDate: dateStringSchema.optional(),
    search: z.string().max(200).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const costCenterSummaryQuerySchema = z.object({
    startDate: dateStringSchema.optional(),
    endDate: dateStringSchema.optional(),
});

export const listCategoriesQuerySchema = z.object({
    type: z.string().optional(),
});

export const commissionAdjustmentsQuerySchema = z.object({
    status: z.string().optional(),
    userId: z.string().optional(),
});

// Body schemas for ALTO fixes
export const closeMonthSchema = z.object({
    month: z.number().int().min(1).max(12, 'Mês deve estar entre 1 e 12'),
    year: z.number().int().min(2020).max(2100, 'Ano inválido'),
});

export const openMonthSchema = z.object({
    month: z.number().int().min(1).max(12, 'Mês deve estar entre 1 e 12'),
    year: z.number().int().min(2020).max(2100, 'Ano inválido'),
    reason: z.string().min(15, 'Justificativa deve ter pelo menos 15 caracteres').max(255),
});

export const resolveAdjustmentSchema = z.object({
    adjustmentId: z.string().min(1, 'adjustmentId é obrigatório'),
    action: z.enum(['ADJUST', 'DISMISS'], { errorMap: () => ({ message: 'action deve ser ADJUST ou DISMISS' }) }),
    note: z.string().max(255).optional().nullable(),
});

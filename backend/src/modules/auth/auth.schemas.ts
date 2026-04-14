import { z } from 'zod';

/**
 * Validação de CNPJ com checksum (algoritmo oficial brasileiro)
 * Retorna true se CNPJ for válido, false caso contrário
 */
function validateCNPJ(cnpj: string): boolean {
    if (!cnpj || cnpj.length !== 14) return false;
    if (/^(\d)\1+$/.test(cnpj)) return false; // Rejeitasequências como 11111111111111

    // Verificação do primeiro dígito
    const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum1 = 0;
    for (let i = 0; i < 12; i++) {
        sum1 += parseInt(cnpj[i]) * weights1[i];
    }
    const remainder1 = sum1 % 11;
    const digit1 = remainder1 < 2 ? 0 : 11 - remainder1;

    if (parseInt(cnpj[12]) !== digit1) return false;

    // Verificação do segundo dígito
    const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum2 = 0;
    for (let i = 0; i < 13; i++) {
        sum2 += parseInt(cnpj[i]) * weights2[i];
    }
    const remainder2 = sum2 % 11;
    const digit2 = remainder2 < 2 ? 0 : 11 - remainder2;

    if (parseInt(cnpj[13]) !== digit2) return false;

    return true;
}

export const registerSchema = z.object({
    storeName: z
        .string()
        .min(2, 'Store name must be at least 2 characters')
        .max(100, 'Store name must be at most 100 characters')
        .trim(),
    name: z
        .string()
        .min(2, 'Name must be at least 2 characters')
        .max(100, 'Name must be at most 100 characters')
        .trim(),
    email: z
        .string()
        .email('Invalid email address')
        .max(255, 'Email too long')
        .toLowerCase()
        .trim(),
    password: z
        .string()
        .min(8, 'Password must be at least 8 characters')
        .max(128, 'Password too long')
        .regex(
            /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
            'Password must contain at least one lowercase, one uppercase, and one digit'
        ),
    cnpj: z
        .string()
        .regex(/^\d{14}$/, 'CNPJ must be exactly 14 digits')
        .refine(validateCNPJ, 'CNPJ checksum inválido')
        .optional(),
    phone: z
        .string()
        .min(10, 'Phone must be at least 10 digits')
        .max(15, 'Phone too long')
        .optional(),
});

export const loginSchema = z.object({
    email: z
        .string()
        .email('Invalid email address')
        .toLowerCase()
        .trim(),
    password: z
        .string()
        .min(1, 'Password is required'),
    storeSlug: z
        .string()
        .optional(), // Make it optional for the new "Zero Slug" flow
    // Server-side context (opcional - preenchido pelo controller)
    ipAddress: z.string().optional(),
    userAgent: z.string().optional(),
});

export const refreshSchema = z.object({
    refreshToken: z
        .string()
        .min(1, 'Refresh token is required'),
});

export const forgotPasswordSchema = z.object({
    email: z
        .string()
        .email('Invalid email address')
        .max(255, 'Email too long')
        .toLowerCase()
        .trim(),
});

export const resetPasswordSchema = z.object({
    token: z
        .string()
        .min(1, 'Token is required'),
    newPassword: z
        .string()
        .min(8, 'Password must be at least 8 characters')
        .max(128, 'Password too long')
        .regex(
            /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
            'Password must contain at least one lowercase, one uppercase, and one digit'
        ),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type SwitchStoreInput = z.infer<typeof switchStoreSchema>;

export const switchStoreSchema = z.object({
    storeId: z.string().min(1, 'Store ID is required'),
});

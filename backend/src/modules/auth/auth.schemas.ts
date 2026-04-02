import { z } from 'zod';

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

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;

import { z } from 'zod';

export const createClientSchema = z.object({
    name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').max(200),
    email: z.string().email('Email inválido').optional().or(z.literal('')),
    phone: z.string().min(8, 'Telefone inválido').optional().or(z.literal('')),
    phone2: z.string().optional().or(z.literal('')),
    cpfCnpj: z.string().optional().or(z.literal('')),
    birthDate: z.string().optional().or(z.literal('')),
    zipCode: z.string().optional().or(z.literal('')),
    street: z.string().optional().or(z.literal('')),
    number: z.string().optional().or(z.literal('')),
    complement: z.string().optional().or(z.literal('')),
    neighborhood: z.string().optional().or(z.literal('')),
    city: z.string().optional().or(z.literal('')),
    state: z.string().optional().or(z.literal('')),
    notes: z.string().optional().or(z.literal('')),
    source: z.string().optional().or(z.literal('')),
});

export const updateClientSchema = createClientSchema.partial();

export const listClientsSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    status: z.enum(['active', 'inactive', 'all']).optional().default('all'),
    sortBy: z.enum(['name', 'createdAt', 'updatedAt']).optional().default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

export type CreateClientInput = z.infer<typeof createClientSchema>;
export type UpdateClientInput = z.infer<typeof updateClientSchema>;
export type ListClientsInput = z.infer<typeof listClientsSchema>;

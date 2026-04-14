import { z } from 'zod';

const BRAZILIAN_STATES = [
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
    'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
    'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

// CPF: 11 digits, CNPJ: 14 digits — accept both formats
const cpfCnpjRegex = /^\d{11}$|^\d{14}$/;
const phoneRegex = /^\d{8,20}$/;
const cepRegex = /^\d{5}-?\d{3}$/;

export const createClientSchema = z.object({
    name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').max(200),
    email: z.string().email('Email inválido').max(200).optional(),
    phone: z.string().regex(phoneRegex, 'Telefone inválido').max(20).optional(),
    phone2: z.string().max(20).optional(),
    cpfCnpj: z.string().regex(cpfCnpjRegex, 'CPF/CNPJ inválido').max(20).optional(),
    birthDate: z.string().max(10).optional(),
    zipCode: z.string().regex(cepRegex, 'CEP inválido').max(10).optional(),
    street: z.string().max(200).optional(),
    number: z.string().max(20).optional(),
    complement: z.string().max(100).optional(),
    neighborhood: z.string().max(100).optional(),
    city: z.string().max(100).optional(),
    state: z.enum(BRAZILIAN_STATES).optional(),
    notes: z.string().max(2000).optional(),
    source: z.string().max(100).optional(),
});

export const updateClientSchema = createClientSchema.partial();

export const listClientsSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().max(200).optional(),
    status: z.enum(['active', 'inactive', 'all']).optional().default('all'),
    sortBy: z.enum(['name', 'createdAt', 'updatedAt']).optional().default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

export type CreateClientInput = z.infer<typeof createClientSchema>;
export type UpdateClientInput = z.infer<typeof updateClientSchema>;
export type ListClientsInput = z.infer<typeof listClientsSchema>;

import { z } from 'zod';

const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
  'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

const BUSINESS_TYPES = [
  'assistência_celulares',
  'loja_tecnologia',
  'assistência_notebooks',
  'rede_lojas',
  'outro',
] as const;

const HOW_FOUND_OPTIONS = [
  'instagram_tiktok',
  'indicacao',
  'google',
  'influencer',
  'parceiro_fornecedor',
  'youtube',
  'outro',
] as const;

export const createTrialSchema = z.object({
  name: z
    .string()
    .min(3, 'Nome precisa de pelo menos 3 caracteres')
    .max(100, 'Nome muito longo')
    .trim(),

  whatsapp: z
    .string()
    .min(10, 'WhatsApp precisa de pelo menos 10 dígitos')
    .max(15, 'WhatsApp muito longo')
    .regex(/^\d+$/, 'WhatsApp deve conter apenas números')
    .transform((v) => v.replace(/\D/g, '')),

  email: z
    .string()
    .email('E-mail inválido')
    .max(255)
    .toLowerCase()
    .trim(),

  storeName: z
    .string()
    .min(3, 'Nome da loja precisa de pelo menos 3 caracteres')
    .max(100, 'Nome da loja muito longo')
    .trim(),

  city: z
    .string()
    .min(2, 'Cidade é obrigatória')
    .max(100)
    .trim(),

  state: z.enum(BRAZILIAN_STATES, {
    errorMap: () => ({ message: 'Selecione um estado' }),
  }),

  howFound: z.enum(HOW_FOUND_OPTIONS, {
    errorMap: () => ({ message: 'Selecione como nos conheceu' }),
  }),

  businessType: z.enum(BUSINESS_TYPES, {
    errorMap: () => ({ message: 'Selecione o tipo de negócio' }),
  }),

  technicianCount: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : undefined))
    .pipe(z.number().int().min(1, 'Deve ser pelo menos 1 técnico').max(10000, 'Máximo de 10000 técnicos')),

  couponCode: z
    .string()
    .max(50)
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().toUpperCase() : undefined)),

  utmSource: z.string().max(255).optional(),
  utmMedium: z.string().max(255).optional(),
  utmCampaign: z.string().max(255).optional(),
  utmContent: z.string().max(255).optional(),

  ipAddress: z.string().optional(),
  userAgent: z.string().optional(),

  password: z
    .string()
    .min(8, 'Senha precisa de pelo menos 8 caracteres')
    .max(128)
    .regex(/^[^\s]+$/, 'Senha não pode conter espaços')
    .regex(/[A-Z]/, 'Senha precisa de pelo menos 1 letra maiúscula')
    .regex(/[a-z]/, 'Senha precisa de pelo menos 1 letra minúscula')
    .regex(/[0-9]/, 'Senha precisa de pelo menos 1 número')
    .regex(/[!@#$%^&*(),.?":{}|<>]/, 'Senha precisa de pelo menos 1 caractere especial'),
});

export const resendConfirmationSchema = z.object({
  email: z.string().email('E-mail inválido').toLowerCase().trim(),
});

export type CreateTrialInput = z.infer<typeof createTrialSchema>;
export type ResendConfirmationInput = z.infer<typeof resendConfirmationSchema>;

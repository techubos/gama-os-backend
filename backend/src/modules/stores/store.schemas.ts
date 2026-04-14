import { z } from 'zod';

// ============================================================
// STORE SETTINGS SCHEMAS
// ============================================================

const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
  'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

const LINK_BIO_THEMES = ['classico', 'moderno', 'dark', 'minimal'] as const;

const socialMediaSchema = z.object({
  whatsapp: z.string().max(20).optional(),
  phone: z.string().max(20).optional(),
  email: z.string().email().max(255).optional(),
  instagram: z.string().max(100).optional(),
  facebook: z.string().max(100).optional(),
  website: z.string().url().max(255).optional().nullable(),
});

const addressSchema = z.object({
  street: z.string().max(200).optional(),
  number: z.string().max(20).optional(),
  complement: z.string().max(100).optional().nullable(),
  neighborhood: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  state: z.enum(BRAZILIAN_STATES).optional(),
  cep: z.string().regex(/^\d{5}-?\d{3}$/, 'CEP inválido').max(9).optional(),
  country: z.string().max(100).default('Brasil'),
});

const businessHoursDaySchema = z.object({
  open: z.string().regex(/^\d{2}:\d{2}$/, 'Horário inválido (HH:MM)').optional(),
  close: z.string().regex(/^\d{2}:\d{2}$/, 'Horário inválido (HH:MM)').optional(),
  lunchStart: z.string().regex(/^\d{2}:\d{2}$/, 'Horário inválido (HH:MM)').optional().nullable(),
  lunchEnd: z.string().regex(/^\d{2}:\d{2}$/, 'Horário inválido (HH:MM)').optional().nullable(),
  closed: z.boolean().default(false),
});

const businessHoursSchema = z.object({
  monday: businessHoursDaySchema.default({}),
  tuesday: businessHoursDaySchema.default({}),
  wednesday: businessHoursDaySchema.default({}),
  thursday: businessHoursDaySchema.default({}),
  friday: businessHoursDaySchema.default({}),
  saturday: businessHoursDaySchema.default({}),
  sunday: businessHoursDaySchema.default({ closed: true }),
  timezone: z.string().max(50).default('America/Sao_Paulo'),
  notes: z.string().max(500).optional().nullable(),
});

const linkSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1, 'Título é obrigatório').max(100),
  url: z.string().url('URL inválida').max(500),
  icon: z.string().max(50).optional(),
  order: z.number().int().min(0).default(0),
  enabled: z.boolean().default(true),
});

const linkBioConfigSchema = z.object({
  links: z.array(linkSchema).max(20, 'Máximo de 20 links'),
  theme: z.enum(LINK_BIO_THEMES).default('classico'),
  social: socialMediaSchema.optional(),
  enabled: z.boolean().default(false),
  headline: z.string().max(200).optional().nullable(),
  bio: z.string().max(500).optional().nullable(),
});

// ============================================================
// MAIN STORE SETTINGS SCHEMA
// ============================================================

export const storeSettingsSchema = z.object({
  // Identidade visual
  logo_url: z.string().url().max(500).optional().nullable(),
  banner_url: z.string().url().max(500).optional().nullable(),
  cover_url: z.string().url().max(500).optional().nullable(),
  description: z.string().max(1000).optional().nullable(),
  tagline: z.string().max(200).optional().nullable(),

  // Documentos
  cnpj: z.string().regex(/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/, 'CNPJ inválido').max(20).optional().nullable(),
  ie: z.string().max(20).optional().nullable(), // Inscrição Estadual
  im: z.string().max(20).optional().nullable(), // Inscrição Municipal

  // Localização
  address: addressSchema.optional(),
  city: z.string().max(100).optional(),
  state: z.enum(BRAZILIAN_STATES).optional(),
  cep: z.string().regex(/^\d{5}-?\d{3}$/, 'CEP inválido').max(9).optional(),
  neighborhood: z.string().max(100).optional(),
  complement: z.string().max(100).optional().nullable(),
  number: z.string().max(20).optional(),
  city2: z.string().max(100).optional(), // fallback para city
  openingDate: z.string().max(10).optional().nullable(), // YYYY-MM-DD

  // Contato
  phone: z.string().max(20).optional().nullable(),
  whatsapp: z.string().max(20).optional().nullable(),
  email: z.string().email().max(255).optional().nullable(),
  instagram: z.string().max(100).optional().nullable(),
  facebook: z.string().max(100).optional().nullable(),
  website: z.string().url().max(255).optional().nullable(),

  // Redes sociais (schema estruturado)
  social_media: socialMediaSchema.optional(),

  // Horários de funcionamento
  business_hours: businessHoursSchema.optional(),

  // Terms legais
  os_terms: z.string().max(5000).optional().nullable(),
  warranty_terms: z.string().max(5000).optional().nullable(),
  sale_terms: z.string().max(5000).optional().nullable(),

  // Preferências
  theme: z.string().max(50).optional().nullable(),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Cor hexadecimal inválida').max(7).optional().nullable(),

  // Custom fields
  custom_fields: z.record(z.any()).optional(),

  // Link Bio
  link_bio: linkBioConfigSchema.optional(),
});

export type StoreSettingsInput = z.infer<typeof storeSettingsSchema>;
export type LinkBioConfig = z.infer<typeof linkBioConfigSchema>;
export type BusinessHours = z.infer<typeof businessHoursSchema>;
export type Address = z.infer<typeof addressSchema>;

// ============================================================
// LINK BIO SCHEMA (for link-bio routes)
// ============================================================

export const linkBioUpdateSchema = z.object({
  links: z.array(linkSchema).max(20).default([]),
  theme: z.enum(LINK_BIO_THEMES).default('classico'),
  social: socialMediaSchema.optional(),
  enabled: z.boolean().default(false),
  headline: z.string().max(200).optional().nullable(),
  bio: z.string().max(500).optional().nullable(),
});

// ============================================================
// PARTIAL UPDATES (for PATCH operations)
// ============================================================

// Extended schema for updates includes store convenience fields (storeName, storeCnpj, storePhone)
// These map to the Store root fields name, cnpj, phone
const storeConvenienceFields = z.object({
  storeName: z.string().max(200).optional(),
  storeCnpj: z.string().regex(/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/, 'CNPJ inválido').max(20).optional().nullable(),
  storePhone: z.string().max(20).optional().nullable(),
});

export const updateStoreSettingsSchema = storeSettingsSchema.merge(storeConvenienceFields).partial();
export type UpdateStoreSettingsInput = z.infer<typeof updateStoreSettingsSchema>;

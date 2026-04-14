import { z } from 'zod';

const printFormatEnum = z.enum(['A4', 'A5', '80mm', '52mm', 'A4 · 2 Vias']);
const printModelEnum = z.enum(['classic', 'modern', 'compact']);

export const updatePrintConfigSchema = z.object({
    docType: z.string().min(1, 'docType é obrigatório'),
    format: printFormatEnum.optional(),
    model: printModelEnum.optional(),
    showQRCode: z.boolean().optional(),
    includeTerms: z.boolean().optional(),
});

export const updateGlobalPrintConfigSchema = z.object({
    storeName: z.string().max(255).optional(),
    cnpj: z.string().max(20).optional(),
    address: z.string().max(500).optional(),
    phone: z.string().max(20).optional(),
    whatsapp: z.string().max(20).optional(),
    email: z.string().max(255).optional().refine(val => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
        message: 'Email inválido',
    }),
    logoUrl: z.string().url().max(500).optional().or(z.literal('')),
});

export const previewHtmlSchema = z.object({
    docType: z.string().min(1, 'docType é obrigatório'),
    data: z.unknown(),
    config: z.unknown(),
    options: z.unknown().optional(),
});

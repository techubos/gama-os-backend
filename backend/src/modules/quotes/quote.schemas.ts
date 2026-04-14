import { z } from 'zod';
import { QuoteStatus, QuoteItemType } from '@prisma/client';

const quoteItemSchema = z.object({
    type: z.nativeEnum(QuoteItemType),
    productId: z.string().optional().nullable(),
    description: z.string().min(1, 'A descrição do item é obrigatória'),
    quantity: z.number().min(1, 'A quantidade mínima é 1'),
    price: z.number().min(0, 'O preço não pode ser negativo'), // Centavos
    costPrice: z.number().min(0).default(0), // Centavos
    discount: z.number().min(0).default(0) // Centavos
});

const quoteScenarioSchema = z.object({
    name: z.string().min(1, 'O nome do cenário é obrigatório'),
    isRecommended: z.boolean().default(false),
    discount: z.number().min(0).default(0), // Desconto global sobre este cenário (Centavos)
    items: z.array(quoteItemSchema).min(1, 'O cenário deve conter ao menos 1 item')
});

export const createQuoteSchema = z.object({
    body: z.object({
        clientId: z.string().optional().nullable(),
        deviceBrand: z.string().optional().nullable(),
        deviceModel: z.string().optional().nullable(),
        deviceImei: z.string().optional().nullable(),
        issue: z.string().optional().nullable(),
        diagnosis: z.string().optional().nullable(),
        validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?$/, 'Deve ser ISO datetime').optional().nullable(),
        validityDays: z.number().int().positive().optional(),
        notes: z.string().optional().nullable(),
        scenarios: z.array(quoteScenarioSchema).min(1, 'O orçamento deve ter ao menos 1 cenário')
    })
});

export const updateQuoteSchema = z.object({
    body: z.object({
        clientId: z.string().optional().nullable(),
        deviceBrand: z.string().optional().nullable(),
        deviceModel: z.string().optional().nullable(),
        deviceImei: z.string().optional().nullable(),
        issue: z.string().optional().nullable(),
        diagnosis: z.string().optional().nullable(),
        validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?$/, 'Deve ser ISO datetime').optional().nullable(),
        validityDays: z.number().int().positive().optional(),
        notes: z.string().optional().nullable(),
        scenarios: z.array(quoteScenarioSchema).min(1, 'O orçamento deve ter ao menos 1 cenário')
    })
});

export const updateQuoteStatusSchema = z.object({
    body: z.object({
        status: z.nativeEnum(QuoteStatus),
        lostReason: z.string().optional().nullable()
    })
});

export const convertQuoteSchema = z.object({
    body: z.object({
        scenarioId: z.string().min(1, 'O ID do cenário é obrigatório')
    })
});

export const listQuotesSchema = z.object({
    query: z.object({
        page: z.string().optional(),
        limit: z.string().optional(),
        status: z.nativeEnum(QuoteStatus).optional(),
        clientId: z.string().optional(),
        sellerId: z.string().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional()
    })
});

export const previewQuoteSchema = z.object({
    body: z.object({
        clientId: z.string().optional().nullable(),
        deviceBrand: z.string().optional().nullable(),
        deviceModel: z.string().optional().nullable(),
        deviceImei: z.string().optional().nullable(),
        issue: z.string().optional().nullable(),
        diagnosis: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
        scenarios: z.array(quoteScenarioSchema).min(1, 'O orçamento deve ter ao menos 1 cenário')
    })
});

export const validateConversionSchema = z.object({
    body: z.object({
        quoteId: z.string().min(1, 'quoteId é obrigatório'),
        scenarioId: z.string().optional().nullable(),
    })
});

export const dashboardStatsQuerySchema = z.object({
    startDate: z.string().optional(),
    endDate: z.string().optional(),
});

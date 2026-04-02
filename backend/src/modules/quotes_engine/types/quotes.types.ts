import { QuoteItemType } from '@prisma/client';

export interface QuoteItemInput {
    id?: string;
    type: QuoteItemType;
    productId: string | null;
    description: string;
    quantity: number;
    price: number; // centavos
    costPrice?: number; // centavos
    discount?: number; // centavos
}

export interface QuoteScenarioInput {
    id?: string;
    name: string;
    isRecommended?: boolean;
    discount?: number; // desconto global em centavos
    items: QuoteItemInput[];
}

export interface CalculatedItem extends QuoteItemInput {
    netTotal: number;
    costTotal: number;
    profit: number;
}

export interface CalculatedScenario {
    id?: string;
    name: string;
    isRecommended: boolean;
    discount: number;
    items: CalculatedItem[];
    grossAmount: number;
    netAmount: number;
    costAmount: number;
    profit: number;
    margin: number;
}

export interface QuoteCreateInput {
    clientId: string | null;
    sellerId?: string;
    deviceBrand?: string | null;
    deviceModel?: string | null;
    deviceImei?: string | null;
    issue?: string | null;
    diagnosis?: string | null;
    validUntil?: string | null;
    notes?: string | null;
    validityDays?: number; // dias de validade a partir de agora (alternativa a validUntil)
    scenarios: QuoteScenarioInput[];
}

export interface QuoteUpdateInput extends QuoteCreateInput {
    id: string;
}

export interface PricingEngineResult {
    scenarios: CalculatedScenario[];
}

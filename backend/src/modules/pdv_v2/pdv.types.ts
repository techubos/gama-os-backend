export interface PdvItemV2 {
    productId: string;
    quantity: number;
    unitPrice: number; // centavos
    discount: number; // porcentagem (0-100)
    name?: string;
    isOnDemand?: boolean;
}

export interface PdvPaymentV2 {
    method: 'CASH' | 'PIX' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'BANK_TRANSFER' | 'VOUCHER' | 'INTERNAL_CREDIT' | 'INSTALLMENT' | 'OTHER';
    amount: number; // centavos
    installments: number;
    machineId?: string;
    passFee: boolean;
}

export interface PdvTradeInV2 {
    deviceBrand: string;
    deviceModel: string;
    deviceImei?: string;
    value: number; // centavos
}

export interface PdvCalculationResultV2 {
    subtotal: number;
    discountValue: number;
    total: number;
    totalQty: number;
    paymentsTotal: number;
    totalFees: number;
    change: number;
    profit: number;
    margin: number;
    itemsDetailed: Array<PdvItemV2 & { total: number; subtotal: number }>;
}

/**
 * Input to FinancialEngineV2 with support for pre-computed card fees
 * (allows V2 to use machine-specific DB rates instead of hardcoded defaults).
 */
export interface FinancialEngineV2Input {
    items: PdvItemV2[];
    payments: PdvPaymentV2[];
    globalDiscountPct: number;
    tradeInValue: number;
    productCosts: Record<string, number>;
    productsMap?: Record<string, { salePrice: number; costPrice: number }>;
    /**
     * Optional pre-computed fees per payment index.
     * When provided, the engine uses these instead of computing hardcoded rates.
     * Structure: { [paymentIndex: number]: { feeAmount: number; netAmount: number } }
     */
    preComputedFees?: Record<number, { feeAmount: number; netAmount: number }>;
}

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

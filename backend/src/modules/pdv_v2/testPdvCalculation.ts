import { FinancialEngineV2 } from './engine/financial.engine.js';
import { PdvItemV2, PdvPaymentV2 } from './pdv.types.js';

async function runTests() {
    console.log("=== INICIANDO TESTE PDV_V2 ===");

    // Caso 1: Venda Simples
    const items1: PdvItemV2[] = [
        { productId: 'p1', quantity: 2, unitPrice: 5000, name: 'Produto 1', discount: 0 } // 100.00
    ];
    const costs1 = { 'p1': 3000 };
    const result1 = FinancialEngineV2.calculate({
        items: items1,
        payments: [],
        globalDiscountPct: 0,
        tradeInValue: 0,
        productCosts: costs1
    });

    console.log("Teste 1 (Venda Simples):", result1.total === 10000 ? "PASS" : "FAIL");
    console.log("Subtotal:", result1.subtotal);
    console.log("Lucro:", result1.profit); // 10000 - 6000 = 4000

    // Caso 2: Desconto Global e Item
    const items2: PdvItemV2[] = [
        { productId: 'p1', quantity: 1, unitPrice: 10000, discount: 10 } // 90.00
    ];
    const result2 = FinancialEngineV2.calculate({
        items: items2,
        payments: [],
        globalDiscountPct: 10, // 10% de 90.00 = 9.00 -> 81.00 total
        tradeInValue: 0,
        productCosts: { 'p1': 5000 }
    });

    console.log("Teste 2 (Descontos):", result2.total === 8100 ? "PASS" : `FAIL (Got ${result2.total})`);

    // Caso 3: Troco
    const payments3: PdvPaymentV2[] = [
        { method: 'CASH', amount: 10000, installments: 1, passFee: false }
    ];
    const result3 = FinancialEngineV2.calculate({
        items: items1, // Total 100.00
        payments: payments3,
        globalDiscountPct: 10, // Total 90.00
        tradeInValue: 0,
        productCosts: costs1
    });

    console.log("Teste 3 (Troco):", result3.change === 1000 ? "PASS" : `FAIL (Got ${result3.change})`);

    // Caso 4: Trade-In (Troca)
    const result4 = FinancialEngineV2.calculate({
        items: items1, // 100.00
        payments: [],
        globalDiscountPct: 0,
        tradeInValue: 2000, // -20.00
        productCosts: costs1
    });

    console.log("Teste 4 (Trade-In):", result4.total === 8000 ? "PASS" : `FAIL (Got ${result4.total})`);

    console.log("=== TESTES CONCLUÍDOS ===");
}

runTests().catch(console.error);

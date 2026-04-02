import {
    QuoteScenarioInput,
    CalculatedScenario,
    CalculatedItem
} from '../types/quotes.types.js';

export class PricingEngine {
    /**
     * Calcula um cenário completo com base nos itens e descontos
     */
    static calculateScenario(scenario: QuoteScenarioInput, productMap: Map<string, any>): CalculatedScenario {
        const calculatedItems: CalculatedItem[] = scenario.items.map(item => {
            const product = item.productId ? productMap.get(item.productId) : null;

            // Prioriza o preco vindo do input, mas se for 0 e tiver produto, busca do catalogo
            const unitPrice = item.price > 0 ? item.price : (product?.salePrice || 0);
            const costPrice = product?.costPrice || item.costPrice || 0;

            const grossTotal = unitPrice * item.quantity;
            const discountTotal = (item.discount || 0) * item.quantity;
            const netTotal = Math.max(0, grossTotal - discountTotal);
            const costTotal = costPrice * item.quantity;
            const profit = netTotal - costTotal;

            return {
                ...item,
                price: unitPrice,
                costPrice,
                netTotal,
                costTotal,
                profit
            };
        });

        const grossAmount = calculatedItems.reduce((acc, item) => acc + (item.price * item.quantity), 0);
        const itemsNetTotal = calculatedItems.reduce((acc, item) => acc + item.netTotal, 0);

        // Desconto global do cenário
        const scenarioDiscount = scenario.discount || 0;
        const netAmount = Math.max(0, itemsNetTotal - scenarioDiscount);

        const costAmount = calculatedItems.reduce((acc, item) => acc + item.costTotal, 0);
        const profit = netAmount - costAmount;
        const margin = netAmount > 0 ? (profit / netAmount) * 100 : 0;

        return {
            id: scenario.id,
            name: scenario.name,
            isRecommended: scenario.isRecommended || false,
            discount: scenarioDiscount,
            items: calculatedItems,
            grossAmount,
            netAmount,
            costAmount,
            profit,
            margin
        };
    }

    /**
     * Calcula múltiplos cenários em lote
     */
    static calculateAll(scenarios: QuoteScenarioInput[], productMap: Map<string, any>): CalculatedScenario[] {
        return scenarios.map(s => this.calculateScenario(s, productMap));
    }
}

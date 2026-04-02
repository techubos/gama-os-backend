import { QuotesService } from '../src/modules/quotes_engine/services/quotes.service.js';

async function testPerformance() {
    const storeId = 'f9794e77-504c-4740-9e67-0c67f81525a1'; // Exemplo
    console.time('Pricing Preview (50 items)');

    const mockScenarios = [{
        name: 'Teste Performance',
        items: Array.from({ length: 50 }, (_, i) => ({
            type: 'PRODUCT',
            productId: 'c9066601-3062-4809-9065-ef5fb801b601', // Produto real ou mock
            description: `Item ${i}`,
            quantity: 1,
            price: 1000
        }))
    }];

    try {
        const result = await QuotesService.calculateEngine(storeId, { scenarios: mockScenarios });
        console.timeEnd('Pricing Preview (50 items)');
        console.log('Resultado (primeiro item):', JSON.stringify(result[0].items[0], null, 2));
    } catch (error) {
        console.error('Erro no cálculo:', error);
    }
}

testPerformance();

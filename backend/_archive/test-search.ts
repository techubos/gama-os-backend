import { prisma } from './src/config/database.js';
import { FinanceService } from './src/modules/finances/finance.service.js';

async function testBackendSearch() {
    console.log('--- TESTING BACKEND SEARCH ---');

    // Find a valid storeId
    const store = await prisma.store.findFirst();
    if (!store) {
        console.error('No store found.');
        return;
    }
    const storeId = store.id;

    console.log(`Testing search for 'ajuste' in Store: ${storeId}`);

    try {
        const results = await FinanceService.listTransactions(storeId, { search: 'ajuste' });
        console.log(`Found ${results.transactions.length} transactions with 'ajuste'.`);

        results.transactions.forEach(t => {
            console.log(`- [${t.type}] ${t.description} (Notes: ${t.notes || 'N/A'})`);
        });

        console.log('\nSearch validation successful.');
    } catch (e) {
        console.error(`Search test failed: ${e.message}`);
    }
}

testBackendSearch().then(() => process.exit(0));

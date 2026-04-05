import { FinanceService } from './src/modules/finances/finance.service.js';
import { prisma } from './src/config/database.js';

async function debugFinance() {
    console.log('--- DEBUG FINANCE START ---');
    try {
        const store = await prisma.store.findFirst();
        if (!store) {
            console.log('No store found');
            return;
        }
        const month = new Date().toISOString().slice(0, 7);
        console.log('Testing with storeId:', store.id, 'month:', month);
        
        const data = await FinanceService.getCommissions(store.id, month);
        console.log('Success! Data count:', data.length);
        console.log('--- DEBUG FINANCE SUCCESS ---');
    } catch (error) {
        console.error('--- DEBUG FINANCE FAILED ---');
        console.error(error);
    } finally {
        await prisma.$disconnect();
    }
}

debugFinance();

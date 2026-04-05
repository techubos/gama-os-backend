
import { ReportService } from '../src/modules/reports/report.service.js';
import { prisma } from '../src/config/database.js';

async function test() {
    try {
        console.log('Testing ReportService.getOverview...');
        // Tentar obter a primeira loja
        const store = await prisma.store.findFirst();
        if (!store) {
            console.error('No store found in database');
            process.exit(1);
        }

        const storeId = store.id;
        console.log(`Using storeId: ${storeId}`);

        const overview = await ReportService.getOverview(storeId);
        console.log('Overview result:', JSON.stringify(overview, null, 2));

        console.log('Testing ReportService.getHealthCenter...');
        const health = await ReportService.getHealthCenter(storeId);
        console.log('Health result:', JSON.stringify(health, null, 2));

        console.log('Testing ReportService.getInsights...');
        const insights = await ReportService.getInsights(storeId);
        console.log('Insights result:', JSON.stringify(insights, null, 2));

        console.log('SUCCESS: All services executed without crash');
    } catch (error) {
        console.error('CRASH DETECTED:', error);
        if (error instanceof Error) {
            console.error('Stack:', error.stack);
        }
    } finally {
        await prisma.$disconnect();
    }
}

test();

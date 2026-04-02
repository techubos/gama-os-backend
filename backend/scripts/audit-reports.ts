import { ReportService } from '../src/modules/reports/report.service.js';
import { BuilderService } from '../src/modules/reports/builder.service.js';
import { prisma } from '../src/config/database.js';

async function runAudit() {
    console.log('--- RELATÓRIO DE AUDITORIA DE BACKEND ---');

    let store = await prisma.store.findFirst({ where: { slug: 'gama-store' } });
    if (!store) {
        store = await prisma.store.findFirst();
    }

    if (!store) {
        console.error('Erro: Nenhuma loja encontrada no banco de dados. Execute o seed primeiro.');
        process.exit(1);
    }

    console.log(`Usando Loja: ${store.name} (${store.id})`);

    const storeId = store.id;
    const startDate = new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString();
    const endDate = new Date().toISOString();

    const tests = [
        { name: 'Sales Overview', fn: () => ReportService.getSalesOverview(storeId, startDate, endDate) },
        { name: 'Finances Overview', fn: () => ReportService.getFinancesOverview(storeId, startDate, endDate) },
        { name: 'OS Stats', fn: () => ReportService.getOSStats(storeId, startDate, endDate) },
        { name: 'Inventory Overview', fn: () => ReportService.getInventoryOverview(storeId) },
        { name: 'Team Performance', fn: () => ReportService.getTeamPerformance(storeId, startDate, endDate) },
        { name: 'Devices Report', fn: () => ReportService.getDevicesReport(storeId, startDate, endDate) },
        { name: 'Health Center', fn: () => ReportService.getHealthCenter(storeId) },
        {
            name: 'Builder: Sales', fn: () => BuilderService.generateReport(storeId, {
                module: 'sale',
                fields: ['number', 'netAmount', 'status'],
                dateRange: { startDate, endDate }
            })
        },
        {
            name: 'Builder: GroupBy Brand', fn: () => BuilderService.generateReport(storeId, {
                module: 'product',
                fields: ['name', 'stock'],
                groupBy: ['brand'],
                metrics: [{ type: 'sum', field: 'stock' }]
            })
        }
    ];

    for (const test of tests) {
        try {
            console.log(`\nTesting: ${test.name}...`);
            const start = Date.now();
            const result = await test.fn();
            const duration = Date.now() - start;
            console.log(`✅ Success (${duration}ms)`);
            // console.log(JSON.stringify(result, null, 2).slice(0, 200) + '...');
        } catch (error: any) {
            console.error(`❌ Failed: ${test.name}`);
            console.error(error.stack || error.message);
        }
    }

    console.log('\n--- FIM DA AUDITORIA ---');
    process.exit(0);
}

runAudit().catch(err => {
    console.error('Erro fatal na auditoria:', err);
    process.exit(1);
});

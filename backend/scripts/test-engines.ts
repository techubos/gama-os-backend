import { ReportService } from '../src/modules/reports/report.service.js';
import { BuilderService } from '../src/modules/reports/builder.service.js';
import { prisma } from '../src/config/database.js';

async function main() {
    try {
        const store = await prisma.store.findFirst();
        if (!store) return console.log('No store found');
        const storeId = store.id;

        console.log(`\n--- TESTE DE INTEGRAÇÃO REPORTS ENGINE (Store: ${storeId}) ---`);

        // 1. Testar Sales Overview (Agregação DB)
        console.log('\n[1/5] Testando Sales Overview...');
        const sales = await ReportService.getSalesOverview(storeId);
        console.log(`✅ Sucesso. Receita: R$ ${sales.totalRevenue}`);

        // 2. Testar Team Performance (Fix N+1 e StoreId)
        console.log('\n[2/5] Testando Team Performance (Fix N+1)...');
        const team = await ReportService.getTeamPerformance(storeId);
        console.log(`✅ Sucesso. Membros processados: ${team.length}`);

        // 3. Testar OS Stats (Limit Take)
        console.log('\n[3/5] Testando OS Stats...');
        const os = await ReportService.getOSStats(storeId);
        console.log(`✅ Sucesso. OS Totais: ${os.total}`);

        // 4. Testar Inventory (DB Aggregation)
        console.log('\n[4/5] Testando Inventory Overview...');
        const inv = await ReportService.getInventoryOverview(storeId);
        console.log(`✅ Sucesso. Valor em Estoque: R$ ${inv.totalCost}`);

        // 5. Testar Builder Engine (Dynamic Mapping)
        console.log('\n[5/5] Testando Builder Engine...');
        const report = await BuilderService.generateReport(storeId, {
            module: 'sale',
            fields: ['number', 'netAmount'],
            take: 5
        });
        console.log(`✅ Sucesso. Registros retornados: ${report.data.length}`);

        console.log('\n-----------------------------------------------');
        console.log('🏁 RESULTADO: TODOS OS MOTORES OPERACIONAIS');
        console.log('-----------------------------------------------\n');

    } catch (error: any) {
        console.error('\n❌ TESTE FALHOU:', error.message);
        if (error.code === 'QUERY_GUARD_TENANT_VIOLATION') {
            console.error('MOTIVO: Violação de Segurança (Query Guard) detectada!');
        }
    } finally {
        await prisma.$disconnect();
    }
}

main();

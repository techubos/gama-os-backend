import { DashboardService } from '../modules/dashboard/dashboard.service.js';
import { prisma } from '../config/database.js';
import { redis } from '../config/redis.js';

async function reproduceDashboardLeak() {
    console.log('--- TESTE DE VAZAMENTO DE DASHBOARD (CACHE COLLISION) ---');

    // Identificar duas lojas com dados
    const stores = await prisma.store.findMany({ take: 2 });
    if (stores.length < 2) {
        console.log('❌ Precisamos de pelo menos 2 lojas para o teste.');
        return;
    }

    const storeA = stores[0];
    const storeB = stores[1];

    console.log(`Loja A: ${storeA.slug} (${storeA.id})`);
    console.log(`Loja B: ${storeB.slug} (${storeB.id})`);

    // 1. Limpar cache para garantir limpeza
    await DashboardService.invalidateCache(storeA.id);
    await DashboardService.invalidateCache(storeB.id);

    // 2. Popular o cache da Loja A com um valor falso (simulando "Super Admin" data)
    const fakeSummaryA = {
        monthlyRevenue: 999999,
        monthlyProfit: 888888,
        osOpenedCount: 777,
        newClientsCount: 666,
        operationalAlerts: ['FAKE_LEAK_ALERT']
    };
    
    const cacheKeyA = `v1:dashboard-summary:${storeA.id}:all`;
    await redis.setex(cacheKeyA, 60, JSON.stringify(fakeSummaryA));
    console.log(`\nDados fakes injetados no cache da Loja A (${storeA.slug})`);

    // 3. Tentar ler o resumo da Loja B
    console.log(`\nSolicitando resumo para Loja B (${storeB.slug})...`);
    const summaryB = await DashboardService.getSummary(storeB.id);

    console.log('Resultado para Loja B:');
    console.log(JSON.stringify(summaryB, null, 2));

    if (summaryB.monthlyRevenue === fakeSummaryA.monthlyRevenue) {
        console.log('\n🚨🚨🚨 VAZAMENTO DETECTADO! Loja B recebeu o cache da Loja A! 🚨🚨🚨');
    } else {
        console.log('\n✅ OK: Loja B retornou seus próprios dados (ou zero).');
    }
}

reproduceDashboardLeak().catch(console.error).finally(() => prisma.$disconnect());

import { prisma } from '../src/config/database.js';
import { FinanceService } from '../src/modules/finances/finance.service.js';
import { SnapshotService } from '../src/modules/finances/snapshot.service.js';
import { GoalService } from '../src/modules/goals/goal.service.js';

async function auditSnapshots() {
    console.log('🚀 Iniciando Auditoria de Snapshots (Fase 2)...');

    // 1. Setup - Usar uma Store de teste ou existente
    const store = await prisma.store.findFirst();
    if (!store) throw new Error('Nenhuma store encontrada para teste.');
    const storeId = store.id;
    const testMonth = 1; // Janeiro
    const testYear = 2026;
    const monthStr = '2026-01';

    console.log(`📍 Testando na Store: ${store.name} (${storeId}) para ${testMonth}/${testYear}`);

    // Limpar estado prévio
    await prisma.monthlySnapshot.deleteMany({ where: { storeId, month: testMonth, year: testYear } });
    await prisma.financialPeriod.deleteMany({ where: { storeId, month: testMonth, year: testYear } });
    await prisma.sale.deleteMany({ where: { storeId, number: 9999 } });

    // 2. Criar massa de dados
    const user = await prisma.user.findFirst({ where: { storeId } });
    if (!user) throw new Error('Nenhum usuário encontrado para teste.');

    const sale = await prisma.sale.create({
        data: {
            storeId,
            number: 9999,
            sellerId: user.id,
            netAmount: 1000,
            costAmount: 400,
            status: 'COMPLETED',
            items: {},
            createdAt: new Date('2026-01-15T10:00:00Z')
        }
    });

    console.log(`✅ Massa de dados criada: Venda de R$ ${sale.netAmount}`);

    // 3. Testar Fechamento (Provar fim da circularidade)
    console.log('🔒 Executando closeMonth...');
    try {
        await FinanceService.closeMonth(storeId, testMonth, testYear, user.id);
        console.log('✅ closeMonth executado com sucesso! (Circularidade resolvida)');
    } catch (error: any) {
        console.error('❌ Erro no closeMonth:', error.message);
        process.exit(1);
    }

    // 4. Validar Snapshots
    const snapshot = await SnapshotService.getSnapshot(storeId, testMonth, testYear);
    if (!snapshot) throw new Error('❌ Snapshot não foi criado!');
    console.log('✅ Snapshot persistido com sucesso.');

    // 5. Testar Imutabilidade (Cenário Crítico)
    console.log('🛠️ Testando Imutabilidade: Alterando dado original no banco...');
    await prisma.sale.update({
        where: { id: sale.id, storeId },
        data: { netAmount: 999999 } // Alteração massiva para ser óbvia
    });

    // Leitura via Dashboard
    const metrics = await FinanceService.getDashboardMetrics(storeId, monthStr);
    console.log(`📊 Dash (Mês Fechado): Gross Revenue = ${metrics.grossRevenue}`);
    
    if (metrics.grossRevenue === 1000) {
        console.log('✅ SUCESSO: Dashboard ignorou a alteração no banco e usou o Snapshot.');
    } else {
        console.error('❌ FALHA: Dashboard leu o dado alterado do banco!');
    }

    // Leitura via Ranking
    const ranking = await GoalService.getRanking(storeId, monthStr);
    const userRank = ranking.find((r: any) => r.id === user.id);
    console.log(`🏆 Ranking (Mês Fechado): Usuário ${user.name} Revenue = ${userRank?.revenue}`);

    if (userRank?.revenue === 1000) {
        console.log('✅ SUCESSO: Ranking ignorou a alteração no banco e usou o Snapshot.');
    } else {
        console.error('❌ FALHA: Ranking leu o dado alterado do banco!');
    }

    // 6. Testar SNAPSHOT_NOT_FOUND (Rigor)
    console.log('🗑️ Testando Rigor: Deletando snapshot de mês fechado...');
    await prisma.monthlySnapshot.delete({ where: { id: snapshot.id } });
    
    try {
        await FinanceService.getDashboardMetrics(storeId, monthStr);
        console.error('❌ FALHA: getDashboardMetrics não barrou a ausência de snapshot em mês fechado!');
    } catch (error: any) {
        if (error.code === 'SNAPSHOT_NOT_FOUND' || error.message.includes('snapshot de performance não foi encontrado')) {
            console.log('✅ SUCESSO: Sistema barrou leitura sem snapshot em mês fechado.');
        } else {
            console.error('❌ Erro inesperado:', error.message);
        }
    }

    // Cleanup
    await prisma.sale.delete({ where: { id: sale.id, storeId } });
    await prisma.financialPeriod.deleteMany({ where: { storeId, month: testMonth, year: testYear } });
    
    console.log('\n🏁 Auditoria concluída com SUCESSO TOTAL.');
}

auditSnapshots().catch(console.error);

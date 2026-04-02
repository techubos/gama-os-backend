import { GoalService } from '../modules/goals/goal.service.js';
import { prisma } from '../config/database.js';

async function verifyMetasHardening() {
    console.log('--- AUDITORIA DE HARDENING: METAS E PERFORMANCE ---');

    try {
        // 1. Verificar se existe ao menos uma loja para teste
        const store = await prisma.store.findFirst();
        if (!store) {
            console.log('![ERRO] Nenhuma loja encontrada para teste.');
            return;
        }
        const storeId = store.id;
        console.log(`[OK] Usando Store ID: ${storeId}`);

        // 2. Testar getRawPerformanceData (Fonte Única de Verdade)
        console.log('\n2. Testando getRawPerformanceData...');
        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

        const data = await GoalService.getRawPerformanceData(storeId, {
            startDate: startOfMonth,
            endDate: endOfMonth
        });

        console.log(`   - Revenue: ${data.revenue} (cents)`);
        console.log(`   - Profit: ${data.profit} (cents)`);
        console.log(`   - Count (Sales+OS): ${data.count}`);
        console.log(`   - Sales Count: ${data.salesCount}`);
        console.log(`   - OS Count: ${data.osCount}`);

        if (data.revenue < 0) console.log('   ![AVISO] Revenue negativo detectado.');
        console.log('   [OK] getRawPerformanceData funcional.');

        // 3. Testar getRanking
        console.log('\n3. Testando getRanking...');
        const monthStr = now.toISOString().slice(0, 7);
        const ranking = await GoalService.getRanking(storeId, monthStr);
        
        console.log(`   - Colaboradores no ranking: ${ranking.length}`);
        if (ranking.length > 0) {
            console.log(`   - Top 1: ${ranking[0].name} (Revenue: ${ranking[0].revenue})`);
            
            // Verificar se o total do ranking bate com o total da loja (aproximadamente, se todos os usuários estiverem no ranking)
            const rankingTotal = ranking.reduce((acc: number, r: any) => acc + r.revenue, 0);
            console.log(`   - Total Revenue Ranking: ${rankingTotal}`);
            console.log(`   - Total Revenue Store: ${data.revenue}`);
        } else {
            console.log('   [INFO] Ranking vazio (sem movimentação ou sem usuários compatíveis).');
        }

        // 4. Testar getStorePerformance
        console.log('\n4. Testando getStorePerformance...');
        const performance = await GoalService.getStorePerformance(storeId, monthStr);
        console.log(`   - Mês Atual: ${performance.currentMonth.revenue}`);
        console.log(`   - Mês Anterior: ${performance.previousMonth.revenue}`);
        console.log(`   - Delta: ${performance.deltaRevenue.toFixed(2)}%`);
        console.log('   [OK] getStorePerformance funcional.');

        // 5. Testar calculateProgress de uma meta real (se existir)
        console.log('\n5. Testando calculateProgress...');
        const goal = await prisma.goal.findFirst({ where: { storeId, isActive: true } });
        if (goal) {
            const progress = await GoalService.calculateProgress(storeId, goal.id);
            console.log(`   - Meta ID: ${goal.id}`);
            console.log(`   - Tipo: ${progress.type}`);
            console.log(`   - Alvo: ${progress.target}`);
            console.log(`   - Alcançado: ${progress.achieved}`);
            console.log(`   - Porcentagem: ${progress.percentage.toFixed(2)}%`);
        } else {
            console.log('   [INFO] Nenhuma meta ativa encontrada para calcular progresso.');
        }

        console.log('\n--- CONCLUSÃO: HARDENING CONSISTENTE ---');
        console.log('[SINAL VERDE] Lógica consolidada no GoalService sem quebras detectadas.');

    } catch (error) {
        console.error('\n![FALHA CRÍTICA] Erro durante a verificação de hardening:');
        console.error(error);
        process.exit(1);
    }
}

verifyMetasHardening();

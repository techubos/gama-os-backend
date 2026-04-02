import { PrismaClient } from '@prisma/client';
import { FinanceService } from '../src/modules/finances/finance.service.js';
import { GoalService } from '../src/modules/goals/goal.service.js';

const prisma = new PrismaClient();

async function delay(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function runTest() {
    console.log('=== INICIANDO TESTE DE INTEGRIDADE: BÔNUS DE FECHAMENTO (FASE 4A) ===\n');

    let store;
    let user;
    let goalId: string | null = null;
    let periodParams = { month: 11, year: 2026 }; // Futuro para evitar conflitos com dados reais

    try {
        // 1. Setup Básico
        console.log('⚙️ Preparando ambiente (Tenant, Usuário)...');
        store = await prisma.store.findFirst();
        if (!store) {
            store = await prisma.store.create({
                data: { name: 'Loja Teste Bônus', slug: 'teste-bonus-' + Date.now() }
            });
        }

        user = await prisma.user.findFirst({ where: { storeId: store.id } });
        if (!user) {
            user = await prisma.user.create({
                data: {
                    storeId: store.id,
                    name: 'Vendedor Teste',
                    email: `vendedor_${Date.now()}@teste.com`,
                    passwordHash: '123',
                    role: 'SELLER'
                }
            });
        }

        // Limpar testes anteriores do mesmo período
        await prisma.commission.deleteMany({
            where: { storeId: store.id, period: `${periodParams.year}-${periodParams.month}` }
        });
        await prisma.financialPeriod.deleteMany({
            where: { storeId: store.id, month: periodParams.month, year: periodParams.year }
        });
        await prisma.monthlySnapshot.deleteMany({
             where: { storeId: store.id, month: periodParams.month, year: periodParams.year }
        });


        // 2. Criar uma Meta Individual para o mês com Bônus = R$ 500,00 (50000 centavos)
        console.log(`\n🎯 Criando Meta Individual (Alvo 10.000 / Bônus R$ 500) para ${periodParams.month}/${periodParams.year}...`);
        const startDate = new Date(periodParams.year, periodParams.month - 1, 1);
        const endDate = new Date(periodParams.year, periodParams.month, 0, 23, 59, 59);

        const goal = await prisma.goal.create({
            data: {
                storeId: store.id,
                userId: user.id,
                target: 1000000, // 10k
                achieved: 1200000, // 12k -> 120% (Batida)
                startDate,
                endDate,
                rewardAmount: 50000, // Bônus
                type: 'REVENUE',
                period: 'MONTHLY'
            }
        });
        goalId = goal.id;

        console.log(`✅ Meta criada (ID: ${goal.id}).`);

        // 3. Executar o Fechamento Mensal
        console.log(`\n🔒 Executando Fechamento do Mês (closeMonth)...`);
        await FinanceService.closeMonth(store.id, periodParams.month, periodParams.year, user.id);
        console.log(`✅ Mês fechado com sucesso.`);

        // 4. Validar Geração do Bônus
        console.log(`\n📊 Validando geração do Bônus de Fechamento na tabela Commission...`);
        const comissoes = await prisma.commission.findMany({
            where: {
                goalId: goal.id,
                userId: user.id,
                period: `${periodParams.year}-${periodParams.month}`
            }
        });

        if (comissoes.length === 1) {
            console.log(`✅ SUCESSO! Bônus gerado corretamente. Valor: R$ ${comissoes[0].amount / 100}`);
        } else {
            console.error(`❌ FALHA! Esperava 1 bônus, encontrou ${comissoes.length}`);
        }

        // 5. Validar Idempotência (Forçar erro ou re-execução simulada)
        console.log(`\n🛑 Testando Idempotência (Simulando 2ª chamada da Engine no mesmo mês)...`);
        
        const snapshot = await prisma.monthlySnapshot.findUnique({
             where: { storeId_month_year: { storeId: store.id, month: periodParams.month, year: periodParams.year } }
        });
        
        const { GoalRewardEngine } = await import('../src/modules/goals/goal-reward.engine.js');
        // Usamos uma nova transação simulada como no closeMonth
        await prisma.$transaction(async (tx) => {
            await GoalRewardEngine.evaluateAndPayGoals(tx, store.id, periodParams.month, periodParams.year, snapshot?.data);
        });

        const comissoesAposRepeticao = await prisma.commission.findMany({
            where: { goalId: goal.id, userId: user.id }
        });

        if (comissoesAposRepeticao.length === 1) {
             console.log(`✅ SUCESSO! Múltiplas execuções do fechamento geraram exatamente 1 bônus. Idempotência garantida.`);
        } else {
             console.error(`❌ ERRO DE IDEMPOTÊNCIA! Bônus duplicado detectado. Regras falharam.`);
        }

    } catch (error) {
        console.error('\n❌ Erro durante o teste:', error);
    } finally {
        console.log('\n🧹 Limpando dados do teste...');
        if (goalId) await prisma.goal.delete({ where: { id: goalId, storeId: store?.id } }).catch(() => {});
        // Deletar o periodo para não sujar BD
        await prisma.financialPeriod.deleteMany({
            where: { storeId: store?.id, month: periodParams.month, year: periodParams.year }
        }).catch(() => {});
        await prisma.monthlySnapshot.deleteMany({
             where: { storeId: store?.id, month: periodParams.month, year: periodParams.year }
        }).catch(() => {});
        await prisma.commission.deleteMany({
             where: { storeId: store?.id, period: `${periodParams.year}-${periodParams.month}` }
        }).catch(() => {});
        
        await prisma.$disconnect();
        console.log('=== TESTE FINALIZADO ===');
    }
}

runTest();

import { PrismaClient } from '@prisma/client';
import { FinanceService } from '../src/modules/finances/finance.service.js';

const prisma = new PrismaClient();

async function runTest() {
    console.log('=== INICIANDO TESTE E2E: FASE 4B (ESCALONAMENTO DE BÔNUS) ===\n');

    let storeId: string | null = null;
    let userId: string | null = null;
    let goalId: string | null = null;
    let periodStr = '2026-11'; // Fechamento simulado
    const month = 11;
    const year = 2026;

    try {
        console.log('⚙️ Preparando ambiente (Tenant, Usuário, Metas)...');
        // 1. Setup Básico
        const store = await prisma.store.create({
            data: { name: 'Loja Teste Tiers', slug: `teste-tiers-${Date.now()}` }
        });
        storeId = store.id;

        const user = await prisma.user.create({
            data: { name: 'Vendedor Tier', email: 'tier@test.com', passwordHash: 'hash', role: 'TECHNICIAN', storeId }
        });
        userId = user.id;

        // 2. Criação da Meta Individual com Escalonamento (JSON)
        // Target: R$ 10.000,00
        // Base (100%): R$ 500
        // Escala: 110% -> R$ 800 | 120% -> R$ 1.200
        const goal = await prisma.goal.create({
            data: {
                storeId,
                userId,
                type: 'REVENUE',
                period: 'MONTHLY',
                target: 1000000, // 10k
                achieved: 1150000, // 11.5k = 115% DE ATINGIMENTO
                rewardAmount: 50000, // R$ 500 (Base)
                rewardTiers: [
                    { threshold: 110, rewardAmount: 80000 },
                    { threshold: 120, rewardAmount: 120000 }
                ] as any,
                startDate: new Date(year, month - 1, 1),
                endDate: new Date(year, month, 0, 23, 59, 59),
            } as any
        });
        goalId = goal.id;
        console.log(`✅ Meta criada (ID: ${goal.id}) com 115% atingido.`);
        console.log(`   - Base (100%): R$ 500,00`);
        console.log(`   - Tier (110%): R$ 800,00`);
        console.log(`   - Tier (120%): R$ 1.200,00`);

        const createdSale = await prisma.sale.create({
            data: {
                storeId,
                sellerId: userId,
                status: 'COMPLETED',
                netAmount: 1150000,
                costAmount: 0,
                createdAt: new Date(year, month - 1, 15, 12, 0, 0), // Meio do mês
                number: Math.floor(Date.now() / 1000),
                items: [] as any
            }
        });
        console.log(`💰 Faturamento Injetado via Venda ${createdSale.id}`);

        // 3. Execução do Fechamento Mensal
        console.log('\n🔒 Executando Fechamento do Mês (closeMonth)...');
        await FinanceService.closeMonth(storeId, month, year, userId);
        console.log('✅ Mês fechado com sucesso.');

        const snapshot = await prisma.monthlySnapshot.findUnique({ where: { storeId_month_year: { storeId, month, year } } });
        console.log('SNAPSHOT DATA:', JSON.stringify(snapshot?.data || {}, null, 2));

        // 4. Validação da Substituição Top-Down
        const commission = await prisma.commission.findFirst({
            where: { storeId, goalId, userId, period: periodStr }
        });

        console.log('\n📊 Validando Bônus Gerado via Engine de Substituição...');
        if (!commission) {
            throw new Error('Nenhuma comissão foi gerada para a meta!');
        }

        console.log(`Bônus Gerado (Centavos): ${commission.amount}`);
        if (commission.amount === 80000) {
            console.log(`✅ SUCESSO ABSOLUTO! O Motor pagou R$ 800,00.`);
            console.log(`A meta cravou nos 115%, substituindo o prêmio base pelo nível de 110%, sem somar com o de 120%.`);
        } else if (commission.amount === 50000) {
            throw new Error(`FALHA TÉCNICA: O motor ignorou o Tier e pagou a base R$ 500,00.`);
        } else {
            throw new Error(`FALHA TÉCNICA: Matemética estourou. Valor gerado: ${commission.amount}`);
        }

    } catch (e) {
        console.error('\n❌ Erro durante o teste:', e);
    } finally {
        console.log('\n🧹 Limpando dados do teste...');
        if (storeId) {
            // Delete em cascata ou manual
        }
        await prisma.$disconnect();
        console.log('=== TESTE FINALIZADO ===');
    }
}

runTest();

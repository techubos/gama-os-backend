import { PrismaClient } from '@prisma/client';
import { CrmService } from '../src/modules/crm/crm.service.js';

const prisma = new PrismaClient();

async function runTest() {
  const storeId = 'cmmpd50d300001yig6cnf5sw2';
  const sellerId = 'cmn0b5hvp00021ysipbhymt8m';
  const clientId = 'cmmpde6gs000d1y3isryijovt';

  console.log('--- Iniciando Teste de CRM Analytics (Runtime Bypass) ---\n');

  try {
    // 1. Limpeza
    await prisma.quote.deleteMany({ where: { storeId, number: { in: [1001, 1002, 1003] } } as any });
    await prisma.serviceOrder.deleteMany({ where: { storeId, osNumber: { in: [2001] } } as any });

    console.log('1. Criando dados de teste...');

    const now = new Date();
    const tenDaysAgo = new Date(); tenDaysAgo.setDate(now.getDate() - 10);
    const twoDaysAgo = new Date(); twoDaysAgo.setDate(now.getDate() - 2);

    // WIN: OS aprovada há 2 dias
    await prisma.serviceOrder.create({
      data: {
        store: { connect: { id: storeId } },
        client: { connect: { id: clientId } },
        osNumber: 2001,
        status: 'IN_REPAIR' as any,
        createdAt: tenDaysAgo,
        approvedAt: twoDaysAgo,
        lastContactAt: twoDaysAgo,
        totalAmount: 100000
      } as any
    });

    // LOSS: Quote rejeitada há 2 dias
    await prisma.quote.create({
      data: {
        store: { connect: { id: storeId } },
        seller: { connect: { id: sellerId } },
        number: 1001,
        status: 'REJECTED' as any,
        createdAt: tenDaysAgo,
        lostAt: twoDaysAgo,
        lastContactAt: twoDaysAgo,
        scenarios: {
          create: {
            store: { connect: { id: storeId } },
            name: 'Padrão',
            isRecommended: true,
            grossAmount: 50000,
            netAmount: 50000,
          }
        }
      } as any
    });

    // OPEN & STALLED: Quote sem contato há 10 dias
    await prisma.quote.create({
      data: {
        store: { connect: { id: storeId } },
        seller: { connect: { id: sellerId } },
        number: 1002,
        status: 'SENT' as any,
        createdAt: tenDaysAgo,
        lastContactAt: tenDaysAgo,
        scenarios: {
          create: {
            store: { connect: { id: storeId } },
            name: 'Padrão',
            isRecommended: true,
            grossAmount: 200000,
            netAmount: 200000,
          }
        }
      } as any
    });

    console.log('2. Calculando Analytics...');
    const analytics = await CrmService.getAnalyticsData(storeId, 30);

    console.log('\nResultados:');
    console.log('KPIs:', JSON.stringify(analytics.kpis, null, 2));
    console.log('Volumes Comercial:', JSON.stringify(analytics.volumes, null, 2));

    // Validações
    if (analytics.kpis.commercialConversionRate !== 50) {
      console.error('❌ ERRO: Taxa de conversão comercial incorreta. Obtido:', analytics.kpis.commercialConversionRate);
    } else {
      console.log('✅ Taxa de conversão comercial OK (50%)');
    }

    if (analytics.kpis.stalledOpportunitiesCount !== 1) {
      console.error('❌ ERRO: Contagem de estagnados incorreta. Obtido:', analytics.kpis.stalledOpportunitiesCount);
    } else {
      console.log('✅ Oportunidades estagnadas OK (1)');
    }

    // Média de tempo: (10 - 2) = 8 dias
    if (analytics.kpis.avgTimeToWinDays !== 8 || analytics.kpis.avgTimeToLossDays !== 8) {
       console.error('❌ ERRO: Médias de tempo incorretas.', { win: analytics.kpis.avgTimeToWinDays, loss: analytics.kpis.avgTimeToLossDays });
    } else {
      console.log('✅ Médias de tempo OK (8 dias)');
    }

  } catch (error) {
    console.error('❌ Falha no teste:', error);
  } finally {
    await prisma.$disconnect();
  }
}

runTest();

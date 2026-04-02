import { QuoteService } from '../src/modules/quotes/quote.service.js';
import { ServiceOrderService } from '../src/modules/service-orders/service-order.service.js';
import { prisma } from '../src/config/database.js';

async function testCrmFlow() {
  console.log('🚀 Iniciando teste de fluxo CRM...');
  
  // 1. Buscar uma loja e um usuário para teste
  const store = await prisma.store.findFirst();
  const user = await prisma.user.findFirst({ where: { storeId: store?.id } });
  const client = await prisma.client.findFirst({ where: { storeId: store?.id } });

  if (!store || !user || !client) {
    console.error('❌ Erro: Dados de teste (Store/User/Client) não encontrados.');
    return;
  }

  const storeId = store.id;
  const userId = user.id;

  try {
    // --- TESTE QUOTE ---
    console.log('\n--- Testando Quote ---');
    const quote = await QuoteService.create(storeId, userId, {
      clientId: client.id,
      deviceBrand: 'Apple',
      deviceModel: 'iPhone 13',
      issue: 'Tela quebrada',
      scenarios: [
        { name: 'Original', isRecommended: true, items: [{ type: 'SERVICE', description: 'Troca de tela', price: 50000 }] }
      ]
    });
    console.log(`✅ Orçamento #${quote.number} criado. lastContactAt: ${quote.lastContactAt}`);

    // Rejeitar
    const rejectedQuote = await QuoteService.updateStatus(storeId, quote.id, 'REJECTED', 'PRICE');
    console.log(`✅ Orçamento rejeitado. lostAt: ${rejectedQuote.lostAt}, lastContactAt: ${rejectedQuote.lastContactAt}`);

    // --- TESTE CONVERSÃO ---
    console.log('\n--- Testando Conversão ---');
    const quote2 = await QuoteService.create(storeId, userId, {
      clientId: client.id,
      deviceBrand: 'Samsung',
      deviceModel: 'S22',
      issue: 'Bateria',
      scenarios: [
        { name: 'Bateria', isRecommended: true, items: [{ type: 'SERVICE', description: 'Troca bateria', price: 20000 }] }
      ]
    });
    const scenario = quote2.scenarios[0];
    const os = await QuoteService.convertToOrder(storeId, quote2.id, userId, scenario.id);
    console.log(`✅ OS #${os.osNumber} criada via conversão. approvedAt: ${os.approvedAt}, lastContactAt: ${os.lastContactAt}`);

    // --- TESTE OS CANCELAMENTO ---
    console.log('\n--- Testando Cancelamento OS ---');
    const cancelledOs = await ServiceOrderService.updateStatus(storeId, os.id, userId, { status: 'CANCELLED', notes: 'ABANDONED' });
    console.log(`✅ OS cancelada. lostAt: ${cancelledOs.lostAt}, rejectionReason: ${cancelledOs.rejectionReason}`);

    // Limpeza
    await prisma.serviceOrder.deleteMany({ where: { originQuoteId: { in: [quote.id, quote2.id] }, storeId } });
    await prisma.quote.deleteMany({ where: { id: { in: [quote.id, quote2.id] }, storeId } });
    console.log('\n✅ Teste concluído com sucesso!');

  } catch (error) {
    console.error('❌ Erro durante o teste:', error);
  } finally {
    process.exit();
  }
}

testCrmFlow();

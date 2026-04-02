import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  console.log('--- AUDITORIA DE ISOLAMENTO ---');
  
  const users = await prisma.user.findMany({
    where: { email: { contains: 'claude' } },
    include: { store: true }
  });
  
  console.log('\n--- Usuários com "claude" no email ---');
  users.forEach(u => {
    console.log(`User: ${u.email} | ID: ${u.id} | Store: ${u.store.name} (${u.storeId}) | Role: ${u.role}`);
  });

  const latestStores = await prisma.store.findMany({
    take: 5,
    orderBy: { createdAt: 'desc' }
  });
  
  console.log('\n--- Últimas 5 Lojas Criadas ---');
  latestStores.forEach(s => {
    console.log(`Store: ${s.name} | Slug: ${s.slug} | ID: ${s.id} | Created: ${s.createdAt}`);
  });

  // Verificar se há dados da Super Admin vazando
  // Supondo que a Super Admin seja a loja com slug 'gama'
  const superAdminStore = await prisma.store.findUnique({ where: { slug: 'gama' } });
  
  if (superAdminStore) {
    const osCount = await prisma.serviceOrder.count({ where: { storeId: superAdminStore.id } });
    console.log(`\nSuper Admin (gama) OS Count: ${osCount}`);
    
    // Pegar uma OS da Super Admin e ver se ela "aparece" sem storeId filter (o Guard deveria bloquear)
    // Mas aqui estamos usando o cliente base sem guard (ou com? prisma is imported from config usually)
    // Vamos usar o prisma do config para testar o Guard
  }

  // Teste de integridade de Relacionamento
  console.log('\n--- Teste de Integridade de Relacionamento (OS vs Client) ---');
  const checkResults = await prisma.serviceOrder.findMany({
    take: 100,
    select: {
      storeId: true,
      osNumber: true,
      client: { select: { storeId: true } }
    }
  });

  const leaks = checkResults.filter(os => os.storeId !== os.client.storeId);
  if (leaks.length > 0) {
    console.log(`❌ ALERTA: ${leaks.length} registros com storeId inconsistente entre OS e Cliente!`);
    leaks.forEach(l => console.log(`OS Store: ${l.storeId} vs Client Store: ${l.client?.storeId}`));
  } else {
    console.log('✅ OK: Nenhuma inconsistência OS/Cliente detectada em 100 registros.');
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());

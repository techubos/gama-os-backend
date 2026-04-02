import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function testTimeline() {
  const storeId = "cm1v5x7z90000ux7z90000ux7"; // Replace with real store ID if needed, or use first one
  const store = await prisma.store.findFirst();
  if (!store) return console.error("No store found");

  const client = await prisma.client.findFirst({ where: { storeId: store.id } });
  if (!client) return console.error("No client found");

  console.log(`Testing timeline for client: ${client.name} (${client.id})`);

  // Create a Manual Interaction
  const interaction = await prisma.clientInteraction.create({
    data: {
      storeId: store.id,
      clientId: client.id,
      userId: (await prisma.user.findFirst({ where: { storeId: store.id } }))?.id || "",
      type: 'CALL',
      content: 'Ligação de teste para validar timeline'
    }
  });
  console.log("Created manual interaction:", interaction.id);

  // Test Quote -> OS Consolidation
  const quote = await prisma.quote.create({
    data: {
      storeId: store.id,
      clientId: client.id,
      sellerId: interaction.userId,
      number: 9999,
      status: 'CONVERTED',
      scenarios: {
        create: {
          name: 'Cenário Teste',
          storeId: store.id,
          isRecommended: true,
          netAmount: 50000,
          items: {
            create: {
              storeId: store.id,
              type: 'SERVICE',
              description: 'Serviço de Teste',
              quantity: 1,
              price: 50000
            }
          }
        }
      }
    }
  });

  const os = await prisma.serviceOrder.create({
    data: {
      storeId: store.id,
      clientId: client.id,
      osNumber: 9999,
      status: 'IN_REPAIR',
      totalAmount: 50000,
      approvedAt: new Date(),
      originQuoteId: quote.id,
      lastContactAt: new Date()
    }
  });

  console.log("Created quote and converted OS:", quote.id, "->", os.id);

  // Import service to test logic (we'll manually invoke the logic if script is separate)
  // For simplicity, we just check the DB and simulate the query
  const [q, o, i] = await Promise.all([
    prisma.quote.findMany({ where: { clientId: client.id, storeId: store.id } }),
    prisma.serviceOrder.findMany({ where: { clientId: client.id, storeId: store.id } }),
    prisma.clientInteraction.findMany({ where: { clientId: client.id, storeId: store.id } })
  ]);

  console.log(`Found: ${q.length} quotes, ${o.length} orders, ${i.length} interactions`);
  
  // Cleanup test data
  await prisma.clientInteraction.delete({ where: { id: interaction.id } });
  await prisma.serviceOrder.delete({ where: { id: os.id } });
  // Need to delete items and scenarios first due to relations if not cascade
  await prisma.quoteItem.deleteMany({ where: { storeId: store.id } });
  await prisma.quoteScenario.deleteMany({ where: { quoteId: quote.id } });
  await prisma.quote.delete({ where: { id: quote.id } });

  console.log("Test data cleaned up.");
}

testTimeline()
  .catch(console.error)
  .finally(() => prisma.$disconnect());

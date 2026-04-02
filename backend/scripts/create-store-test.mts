import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  // Criar segunda loja
  const store2 = await prisma.store.create({
    data: {
      name: 'Loja Teste 2',
      slug: 'loja-teste-2-' + Date.now()
    }
  });
  console.log('Store2 criado:', store2.id);
  
  // Criar cliente para store2
  const client2 = await prisma.client.create({
    data: {
      storeId: store2.id,
      name: 'Cliente Store 2'
    }
  });
  console.log('Cliente store2 criado:', client2.id);
  
  // Criar quote para store2
  const quote2 = await prisma.quote.create({
    data: {
      storeId: store2.id,
      number: 999,
      sellerId: 'cmn6u2ien00021yt55fhud7kk',
      status: 'DRAFT'
    }
  });
  console.log('Quote store2 criada:', quote2.id);
}

main().finally(() => prisma.$disconnect());

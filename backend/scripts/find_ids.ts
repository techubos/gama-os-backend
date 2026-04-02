import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function findIds() {
    const store = await prisma.store.findFirst();
    const product = await prisma.product.findFirst();

    console.log('--- DATA FOUND ---');
    console.log('Store ID:', store?.id);
    console.log('Product ID:', product?.id);
    console.log('--- END ---');
}

findIds()
    .catch(console.error)
    .finally(() => prisma.$disconnect());

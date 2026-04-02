import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function findIds() {
    const store = await prisma.store.findFirst({ select: { id: true } });
    const user = await prisma.user.findFirst({ select: { id: true, storeId: true } });
    const product = await prisma.product.findFirst({ select: { id: true } });

    console.log('STORE_ID:', store?.id);
    console.log('USER_ID:', user?.id);
    console.log('USER_STORE_ID:', user?.storeId);
    console.log('PRODUCT_ID:', product?.id);

    await prisma.$disconnect();
}

findIds();

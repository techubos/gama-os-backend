import { prisma } from '../src/config/database.js';
import { SaleStatus, OSStatus, TransactionType, TransactionStatus, SaleType } from '@prisma/client';

async function main() {
    const store = await prisma.store.findFirst();
    if (!store) return console.log('No store found');
    const storeId = store.id;

    const user = await prisma.user.findFirst({ where: { storeId } });
    if (!user) return console.log('No user found');
    const userId = user.id;

    // Create a dummy client
    const client = await prisma.client.create({
        data: {
            storeId,
            name: 'Cliente de Teste Perf',
            email: 'perf@teste.com'
        }
    });

    console.log(`Seeding data for store ${storeId} and client ${client.id}...`);

    // Add Sales
    const salesData = Array.from({ length: 1000 }).map((_, i) => ({
        storeId,
        sellerId: userId,
        clientId: client.id,
        number: 1000 + i,
        type: SaleType.PDV,
        items: [],
        grossAmount: 10000 + i,
        netAmount: 9000 + i,
        status: SaleStatus.COMPLETED,
        createdAt: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000)
    }));

    await prisma.sale.createMany({ data: salesData });
    console.log('Added 1000 sales');

    // Add OS
    const osData = Array.from({ length: 1000 }).map((_, i) => ({
        storeId,
        clientId: client.id,
        technicianId: userId,
        osNumber: 2000 + i,
        deviceBrand: 'Apple',
        deviceModel: 'iPhone 13',
        status: OSStatus.DELIVERED,
        totalAmount: 50000,
        createdAt: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000),
        deliveredAt: new Date()
    }));

    await prisma.serviceOrder.createMany({ data: osData });
    console.log('Added 1000 service orders');

    console.log('Seed complete.');
}

main().finally(() => prisma.$disconnect());

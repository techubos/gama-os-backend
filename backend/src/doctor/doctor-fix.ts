import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function run() {
    console.log('🛠️ [DOCTOR FIX] Starting Database Integrity Hardening...\n');

    try {
        await fixOrphanServiceOrders();
        await fixOrphanSales();

        console.log('\n✅ [DOCTOR FIX] Database Integrity Hardening Complete.');
    } catch (error) {
        console.error('❌ [DOCTOR FIX] Failed:', error);
    } finally {
        await prisma.$disconnect();
    }
}

async function fixOrphanServiceOrders() {
    console.log('🔧 Fixing Orphan Service Orders (missing technician)...');

    // Group orphan OS by storeId
    const orphanOrders = await prisma.serviceOrder.findMany({
        where: { technicianId: null },
        select: { id: true, storeId: true }
    });

    if (orphanOrders.length === 0) {
        console.log('   No orphan Service Orders found. Skipping.');
        return;
    }

    const storeIds = [...new Set(orphanOrders.map(o => o.storeId))];
    let fixedCount = 0;

    for (const storeId of storeIds) {
        let fallbackTech = await prisma.user.findFirst({
            where: { storeId, role: 'TECHNICIAN', email: 'system-tech@gama.os' }
        });

        if (!fallbackTech) {
            fallbackTech = await prisma.user.create({
                data: {
                    storeId,
                    name: 'System Technician (Fallback)',
                    email: 'system-tech@gama.os',
                    passwordHash: 'FALLBACK_NO_LOGIN',
                    role: 'TECHNICIAN'
                }
            });
        }

        const osToUpdate = orphanOrders.filter(o => o.storeId === storeId).map(o => o.id);

        await prisma.serviceOrder.updateMany({
            where: { id: { in: osToUpdate } },
            data: { technicianId: fallbackTech.id }
        });

        fixedCount += osToUpdate.length;
    }

    console.log(`   Fixed ${fixedCount} Service Orders.`);
}

async function fixOrphanSales() {
    console.log('🔧 Fixing Orphan Sales (missing client)...');

    const orphanSales = await prisma.sale.findMany({
        where: { clientId: null },
        select: { id: true, storeId: true }
    });

    if (orphanSales.length === 0) {
        console.log('   No orphan Sales found. Skipping.');
        return;
    }

    const storeIds = [...new Set(orphanSales.map(o => o.storeId))];
    let fixedCount = 0;

    for (const storeId of storeIds) {
        let walkInClient = await prisma.client.findFirst({
            where: { storeId, email: 'walk-in@gama.os' }
        });

        if (!walkInClient) {
            walkInClient = await prisma.client.create({
                data: {
                    storeId,
                    name: 'Walk-in Client / Balcão',
                    email: 'walk-in@gama.os',
                    phone: '0000000000'
                }
            });
        }

        const salesToUpdate = orphanSales.filter(o => o.storeId === storeId).map(o => o.id);

        await prisma.sale.updateMany({
            where: { id: { in: salesToUpdate } },
            data: { clientId: walkInClient.id }
        });

        fixedCount += salesToUpdate.length;
    }

    console.log(`   Fixed ${fixedCount} Sales.`);
}

if (require.main === module) {
    run();
}

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function check() {
    const stores = await prisma.store.findMany();
    console.log('Stores:', stores.length);
    for (const s of stores) {
        console.log(' -', s.slug, '|', s.id);
    }

    const snapshots = await prisma.dashboardSnapshot.findMany({ take: 5 });
    console.log('\nDashboardSnapshots:', snapshots.length);
    for (const s of snapshots) {
        console.log(' - storeId:', s.storeId, '| revenue:', s.revenue, '| date:', s.date.toISOString().substring(0,10));
    }

    const metrics = await prisma.storeDailyMetric.findMany({ take: 5 });
    console.log('\nStoreDailyMetrics:', metrics.length);
    for (const m of metrics) {
        console.log(' - storeId:', m.storeId, '| date:', m.date.toISOString().substring(0,10));
    }

    const allStoreIds = new Set(stores.map(s => s.id));
    const badSnapshots = snapshots.filter(s => allStoreIds.has(s.storeId) === false);
    console.log('\nSnapshots with invalid storeId:', badSnapshots.length);

    // Check clients count per store
    for (const store of stores) {
        const count = await prisma.client.count({ where: { storeId: store.id } });
        console.log('Clients in', store.slug + ':', count);
    }

    await prisma.$disconnect();
}
check().catch(e => console.error(e));
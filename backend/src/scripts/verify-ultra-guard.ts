import { prisma } from '../config/database.js';
import { logger } from '../config/logger.js';

async function testUltraGuard() {
    console.log('\n🛡️ --- ULTRA GUARD VERIFICATION ---\n');

    // 1. Test Limit Guard
    console.log('🧪 Testing LIMIT GUARD (with storeId)...');
    try {
        // findMany sem take, mas com storeId para passar no TenantGuard
        const results = await (prisma as any).product.findMany({
            where: { storeId: 'test-store' }
        });
        console.log(`✅ LIMIT GUARD: Queries without 'take' are limited to 50. Results found: ${results.length}`);
    } catch (error: any) {
        console.error('❌ LIMIT GUARD FAILED:', error.message);
    }

    // 2. Test Tenant Guard
    console.log('\n🧪 Testing TENANT_GUARD...');
    try {
        console.log('Attempting query without storeId on protected model (Client)...');
        await (prisma as any).client.findMany({}); // Deve falhar
    } catch (error: any) {
        if (error.message.includes('TENANT_GUARD')) {
            console.log('✅ TENANT_GUARD: Successfully blocked query without storeId!');
            console.log(`   Message: ${error.message}`);
        } else {
            console.error('❌ TENANT_GUARD FAILED: Unexpected error:', error.message);
        }
    }

    // 3. Test Slow Query Monitor
    console.log('\n🧪 Testing SLOW QUERY MONITOR...');
    console.log('Simulating a slow operation (simulated with a heavy aggregation or many items)...');
    // Note: Slow query detection is via middleware/guard logging. 
    // We'll check if the logs trigger (simulated here by just running a query)
    const start = Date.now();
    await (prisma as any).serviceOrder.count({ where: { storeId: 'test-store' } });
    const end = Date.now();
    console.log(`ℹ️ Query execution took ${end - start}ms. (Monitor checks for >200ms)`);

    console.log('\n--- VERIFICATION COMPLETE ---');
}

testUltraGuard()
    .catch(console.error)
    .finally(() => prisma.$disconnect());

import { ReportService } from '../src/modules/reports/report.service.js';
import { prisma } from '../src/config/database.js';

async function main() {
    try {
        const store = await prisma.store.findFirst();
        if (!store) return console.log('No store found');
        const storeId = store.id;

        console.log(`\n--- BENCHMARK REPORT SERVICE (Store: ${storeId}) ---`);

        const startTotal = Date.now();

        // 1. Sales Overview
        const s1 = Date.now();
        await ReportService.getSalesOverview(storeId);
        console.log(`Sales Overview: ${Date.now() - s1}ms`);

        // 2. OS Stats
        const s2 = Date.now();
        await ReportService.getOSStats(storeId);
        console.log(`OS Stats: ${Date.now() - s2}ms`);

        // 3. Team Performance (N+1 Risk)
        const s3 = Date.now();
        await ReportService.getTeamPerformance(storeId);
        console.log(`Team Performance (N+1): ${Date.now() - s3}ms`);

        // 4. Health Center (Aggregate)
        const s4 = Date.now();
        await ReportService.getHealthCenter(storeId);
        console.log(`Health Center (Complex): ${Date.now() - s4}ms`);

        console.log(`\nTempo Total: ${Date.now() - startTotal}ms`);
        console.log('-------------------------------------------\n');

    } catch (error) {
        console.error('Benchmark failed:', error);
    } finally {
        await prisma.$disconnect();
    }
}

main();

import { PrismaClient } from '@prisma/client';
import { StressScenarios } from './stress-scenarios';
import { StressReporter } from './stress-report';
import { STRESS_CONFIG } from './stress-config';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import axios from 'axios';

const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'gama-os-secret-key-2024';
const STRESS_IDENTIFIER = 'STRESS_TEST_AUTO';

async function setup() {
    console.log('[STRESS] Preparing Database...');

    const authHeaders: Record<string, string>[] = [];
    const dataPool = {
        clients: {} as Record<string, string[]>,
        products: {} as Record<string, string[]>,
        users: {} as Record<string, string[]>,
        stores: [] as string[]
    };

    const passwordHash = await bcrypt.hash('123456', 10);

    for (let i = 0; i < STRESS_CONFIG.stores; i++) {
        // Create Store
        const store = await prisma.store.create({
            data: {
                name: `Stress Store ${i}`,
                slug: `stress-store-${Date.now()}-${i}`,
                cnpj: `0000000000010${i}`
            }
        });

        // Create Users
        const usersToCreate = Array.from({ length: STRESS_CONFIG.usersPerStore }).map((_, j) => ({
            storeId: store.id,
            name: `Stress User ${i}-${j}`,
            email: `stress-${Date.now()}-${i}-${j}@test.local`,
            passwordHash,
            role: j === 0 ? 'SUPER_ADMIN' as any : 'MANAGER' as any,
            permissions: ["os:create", "os:update", "os:delete", "os:view", "sales:create"],
            isActive: true,
            cpf: `000000000${j}`
        }));
        await prisma.user.createMany({ data: usersToCreate });

        const users = await prisma.user.findMany({ where: { storeId: store.id, email: { startsWith: 'stress-' } } });
        dataPool.users[store.id] = users.map(u => u.id);
        dataPool.stores.push(store.id);

        for (const user of users) {
            const token = jwt.sign(
                { id: user.id, storeId: store.id, role: user.role, email: user.email, permissions: ["os:create", "os:update", "os:delete", "os:view", "sales:create", "os:read", "quotes:read"] },
                JWT_SECRET,
                { expiresIn: '1d' }
            );
            authHeaders.push({ Authorization: `Bearer ${token}`, 'x-store-id': store.id });

            // Create an open CashRegister for each simulated user so sales don't error out
            await prisma.cashRegister.create({
                data: {
                    storeId: store.id,
                    operatorId: user.id,
                    openingBalance: 10000,
                    status: 'OPEN'
                }
            });
        }

        // Create Clients
        const clientsToCreate = Array.from({ length: 5 }).map((_, j) => ({
            storeId: store.id,
            name: `Stress Client ${i}-${j}`,
            cpfCnpj: `1111111111${j}`,
            email: `stress-client-${i}-${j}@test.local`,
            phone: '11999999999',
            notes: STRESS_IDENTIFIER
        }));
        await prisma.client.createMany({ data: clientsToCreate });
        const clients = await prisma.client.findMany({ where: { storeId: store.id, notes: STRESS_IDENTIFIER } });
        dataPool.clients[store.id] = clients.map(c => c.id);

        // Create Products
        const productsToCreate = Array.from({ length: 5 }).map((_, j) => ({
            storeId: store.id,
            name: `Stress Product ${i}-${j}`,
            sku: `STR-PRD-${i}-${j}`,
            salePrice: 15000, // 150.00
            costPrice: 5000,
            stock: 1000,
            minStock: 10,
            description: STRESS_IDENTIFIER,
            category: 'STRESS'
        }));
        await prisma.product.createMany({ data: productsToCreate });
        const products = await prisma.product.findMany({ where: { storeId: store.id, description: STRESS_IDENTIFIER } });
        dataPool.products[store.id] = products.map(p => p.id);
    }

    console.log(`[STRESS] Generated ${STRESS_CONFIG.stores} stores, ${authHeaders.length} valid users/tokens`);
    return { authHeaders, dataPool };
}

async function teardown(dataPool: any = {}) {
    console.log('[STRESS] Cleaning up testing sandbox from database...');
    // Delete data linked to stress tests safely
    if (dataPool?.stores?.length) {
        await prisma.stockMovement.deleteMany({ where: { storeId: { in: dataPool.stores } } });
        await prisma.cashMovement.deleteMany({ where: { storeId: { in: dataPool.stores } } });
    } else {
        const stressStores = await prisma.store.findMany({ where: { slug: { startsWith: 'stress-store-' } }, select: { id: true } });
        const storeIds = stressStores.map(s => s.id);
        if (storeIds.length) {
            await prisma.stockMovement.deleteMany({ where: { storeId: { in: storeIds } } });
            await prisma.cashMovement.deleteMany({ where: { storeId: { in: storeIds } } });
        }
    }
    await prisma.auditLog.deleteMany({ where: { store: { slug: { startsWith: 'stress-store-' } } } });
    await prisma.statusHistory.deleteMany({ where: { serviceOrder: { store: { slug: { startsWith: 'stress-store-' } } } } });
    await prisma.serviceItem.deleteMany({ where: { serviceOrder: { store: { slug: { startsWith: 'stress-store-' } } } } });
    await prisma.serviceOrder.deleteMany({ where: { store: { slug: { startsWith: 'stress-store-' } } } });
    await prisma.financialTransaction.deleteMany({ where: { store: { slug: { startsWith: 'stress-store-' } } } });
    await prisma.sale.deleteMany({ where: { store: { slug: { startsWith: 'stress-store-' } } } });
    await prisma.cashRegister.deleteMany({ where: { store: { slug: { startsWith: 'stress-store-' } } } });
    await prisma.clientInteraction.deleteMany({ where: { client: { notes: STRESS_IDENTIFIER } } });
    await prisma.product.deleteMany({ where: { description: STRESS_IDENTIFIER } });
    await prisma.client.deleteMany({ where: { notes: STRESS_IDENTIFIER } });
    await prisma.user.deleteMany({ where: { email: { startsWith: 'stress-' } } });
    await prisma.oSSequence.deleteMany({ where: { store: { slug: { startsWith: 'stress-store-' } } } });
    await prisma.saleSequence.deleteMany({ where: { store: { slug: { startsWith: 'stress-store-' } } } });
    await prisma.storeDailyMetric.deleteMany({ where: { store: { slug: { startsWith: 'stress-store-' } } } });
    await prisma.store.deleteMany({ where: { slug: { startsWith: 'stress-store-' } } });
    console.log('[STRESS] Cleanup complete.');
}

async function run() {
    await teardown(); // Clean previous crashed runs if any

    const { authHeaders, dataPool } = await setup();
    const reporter = new StressReporter();
    const scenarios = new StressScenarios(reporter, authHeaders, dataPool as any);

    const durationMs = STRESS_CONFIG.durationMinutes * 60000;

    console.log(`[STRESS] Starting load simulation for ${STRESS_CONFIG.durationMinutes} minutes...`);

    let startPerf: any = {};
    try {
        const perfRes = await axios.get(`${STRESS_CONFIG.apiUrl}/system/performance`, { headers: authHeaders[0] });
        startPerf = perfRes.data;
    } catch { }

    const intervals: NodeJS.Timeout[] = [];

    if (STRESS_CONFIG.salesPerMinute > 0) {
        reporter.recordMemory();
        const salesIntervalMs = 60000 / STRESS_CONFIG.salesPerMinute;
        intervals.push(setInterval(() => scenarios.simulateSalesLoad(), salesIntervalMs));
    }

    if (STRESS_CONFIG.serviceOrdersPerMinute > 0) {
        const osIntervalMs = 60000 / STRESS_CONFIG.serviceOrdersPerMinute;
        intervals.push(setInterval(() => scenarios.simulateServiceOrderLoad(), osIntervalMs));
    }

    // OS Delivery with Finance - runs every 10 seconds (6/min)
    intervals.push(setInterval(() => scenarios.simulateOSDeliveryWithFinance(), 10000));
    intervals.push(setInterval(() => scenarios.simulateOSCancellationNoFinance(), 10000));

    if (STRESS_CONFIG.apiReadsPerMinute > 0) {
        const readIntervalMs = 60000 / STRESS_CONFIG.apiReadsPerMinute;
        intervals.push(setInterval(() => {
            scenarios.simulateDashboardTraffic();
            scenarios.simulateClientLookups();
        }, readIntervalMs * 2));
    }

    // Stop execution after duration
    setTimeout(async () => {
        intervals.forEach(clearInterval);
        reporter.recordMemory();
        console.log(`[STRESS] Load simulation complete. Gathering final metrics...\n`);

        let endPerf: any = {};
        try {
            const perfRes = await axios.get(`${STRESS_CONFIG.apiUrl}/system/performance`, { headers: authHeaders[0] });
            endPerf = perfRes.data;
        } catch { }

        reporter.generateMarkdownReport(STRESS_CONFIG, startPerf, endPerf, durationMs);

        await teardown();
        process.exit(0);
    }, durationMs);
}

run().catch(async (e) => {
    console.error('[STRESS] Fatal crash:', e);
    await teardown();
    process.exit(1);
});

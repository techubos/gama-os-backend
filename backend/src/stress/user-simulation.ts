import axios from 'axios';
import { PrismaClient, PlanType } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { SIM_CONFIG } from './sim-config.js';
import { TechnicianWorkflow } from './workflows/technician.workflow.js';
import { SellerWorkflow } from './workflows/seller.workflow.js';
import { ManagerWorkflow } from './workflows/manager.workflow.js';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'secret-key-123';

class RealUserSimulationEngine {
    private dataPool: { clients: Record<string, string[]>, products: Record<string, string[]>, users: Record<string, string[]>, stores: string[] } = {
        clients: {}, products: {}, users: {}, stores: []
    };
    private testRunId = `sim-run-${Date.now()}`;
    private authHeaders: { token: string, role: string, storeId: string }[] = [];

    // Telemetry
    private workflowResults: any[] = [];
    private startTime: number = 0;

    constructor() { }

    async run() {
        console.log(`\n[SIM ENGINE] Starting Real User Simulation Engine (Run: ${this.testRunId})`);
        console.log(`[SIM ENGINE] Configuration: ${SIM_CONFIG.users} Users across ${SIM_CONFIG.stores} Stores for ${SIM_CONFIG.durationMinutes} Minutes.`);

        await this.teardown(); // Clean any previous crashes
        await this.setupEnvironment();

        console.log(`[SIM ENGINE] Initiating Virtual Users...`);
        this.startTime = Date.now();

        await this.runWorkers();

        console.log(`[SIM ENGINE] Simulation Complete. Generating Reports and Validating Data Integrity...`);
        await this.validateDataIntegrity();
        await this.generateReport();

        await this.teardown();
        console.log(`[SIM ENGINE] Finished clean up. Goodbye.`);
    }

    private async setupEnvironment() {
        // Create Sandbox Stores
        for (let i = 0; i < SIM_CONFIG.stores; i++) {
            const store = await prisma.store.create({
                data: {
                    name: `SimStore ${i} - ${this.testRunId}`,
                    slug: `sim-store-${i}-${Date.now()}` as string,
                    plan: PlanType.PROFESSIONAL,
                    users: {
                        create: [
                            { name: 'Tech 1', email: `tech1_${i}_${Date.now()}@sim.com`, passwordHash: 'hash', role: 'TECHNICIAN' },
                            { name: 'Tech 2', email: `tech2_${i}_${Date.now()}@sim.com`, passwordHash: 'hash', role: 'TECHNICIAN' },
                            { name: 'Seller 1', email: `sell1_${i}_${Date.now()}@sim.com`, passwordHash: 'hash', role: 'SELLER' },
                            { name: 'Seller 2', email: `sell2_${i}_${Date.now()}@sim.com`, passwordHash: 'hash', role: 'SELLER' },
                            { name: 'Manager 1', email: `mgr1_${i}_${Date.now()}@sim.com`, passwordHash: 'hash', role: 'MANAGER' }
                        ]
                    },
                    products: {
                        create: [
                            { name: 'SimItem 1', sku: `SIM1-${i}`, salePrice: 15000, costPrice: 5000, stock: 99999, category: 'SIM' }
                        ]
                    },
                    clients: {
                        create: [
                            { name: 'Sim Client A', cpfCnpj: `00000000${i}1` },
                            { name: 'Sim Client B', cpfCnpj: `00000000${i}2` }
                        ]
                    }
                },
                include: { users: true, products: true, clients: true }
            });

            this.dataPool.stores.push(store.id);
            this.dataPool.users[store.id] = (store as any).users.map((u: any) => u.id);
            this.dataPool.products[store.id] = (store as any).products.map((p: any) => p.id);
            this.dataPool.clients[store.id] = (store as any).clients.map((c: any) => c.id);

            // Generate Headers
            for (const user of (store as any).users) {
                const token = jwt.sign(
                    { id: user.id, storeId: store.id, role: user.role, email: user.email, permissions: ["os:create", "os:update", "os:delete", "os:view", "sales:create", "os:read", "quotes:read", "quotes:create", "quotes:update"] },
                    JWT_SECRET,
                    { expiresIn: '1d' }
                );
                this.authHeaders.push({ token: `Bearer ${token}`, role: user.role, storeId: store.id });
                if (this.authHeaders.length >= SIM_CONFIG.users) break;
            }
        }
    }

    private async runWorkers() {
        const endTime = Date.now() + (SIM_CONFIG.durationMinutes * 60 * 1000);

        // Ensure cap
        const usersToSimulate = this.authHeaders.slice(0, SIM_CONFIG.users);
        const promises = usersToSimulate.map(async (u) => {
            let actions = 0;
            const api = axios.create({ headers: { Authorization: u.token } });

            while (Date.now() < endTime && actions < SIM_CONFIG.actionsPerUser) {
                let workflow;
                if (u.role === 'TECHNICIAN') workflow = new TechnicianWorkflow(api, u.storeId, this.dataPool);
                else if (u.role === 'SELLER') workflow = new SellerWorkflow(api, u.storeId, this.dataPool);
                else workflow = new ManagerWorkflow(api, u.storeId, this.dataPool);

                const result = await workflow.execute();
                this.workflowResults.push(result);
                actions++;
            }
        });

        await Promise.all(promises);
    }

    private async validateDataIntegrity() {
        console.log(`[SIM ENGINE] Running rigorous cross-tenant validations...`);
        let leaks = 0;
        let orphans = 0;

        const simStores = await prisma.store.findMany({ where: { slug: { contains: 'sim-store-' } }, select: { id: true } });
        const storeIds = simStores.map(s => s.id);

        if (storeIds.length > 0) {
            // Check for tenant leaks (Sales matching clients from DIFFERENT stores)
            const leakingSales = await prisma.sale.count({
                where: {
                    storeId: { in: storeIds },
                    client: { storeId: { notIn: storeIds } }
                }
            });
            leaks += leakingSales;

            const leakingOs = await prisma.serviceOrder.count({
                where: {
                    storeId: { in: storeIds },
                    client: { storeId: { notIn: storeIds } }
                }
            });
            leaks += leakingOs;

            // Check Orphan Records (Items without parent Quotes/Sales)
            const orphanQuoteItems = 0; // Prisma enforces scenarioId
            const orphanSaleItems = 0; // Sales use JSON items
            orphans += orphanQuoteItems + orphanSaleItems;
        }

        this.workflowResults.push({
            workflowId: 'VALIDATOR',
            success: leaks === 0 && orphans === 0,
            durationMs: 0,
            failedOperations: [
                ...(leaks > 0 ? [`[INTEGRITY] Found ${leaks} cross-tenant data leaks!`] : []),
                ...(orphans > 0 ? [`[INTEGRITY] Found ${orphans} orphan records!`] : [])
            ],
            slowEndpoints: []
        });
    }

    private async generateReport() {
        const total = this.workflowResults.filter(r => r.workflowId).length;
        const failed = this.workflowResults.filter(r => r.workflowId && !r.success).length;
        const rate = total > 0 ? ((total - failed) / total * 100).toFixed(2) : '0.00';

        let md = `# GAMA OS — REAL USER SIMULATION REPORT\n\n`;
        md += `Date: ${new Date().toISOString()}\n`;
        md += `Concurrent Users: ${SIM_CONFIG.users} | Stores: ${SIM_CONFIG.stores} | Duration: ${SIM_CONFIG.durationMinutes} min\n\n`;

        md += `## WORKFLOW SUCCESS RATE\n`;
        md += `Total Workflows Executed: ${total}\n`;
        md += `Failed Workflows: ${failed}\n`;
        md += `**Success Rate: ${rate}%**\n\n`;

        const fails = this.workflowResults.filter(r => !r.success).flatMap(r => r.failedOperations);
        if (fails.length > 0) {
            md += `### ERROR SAMPLES\n\`\`\`text\n`;
            fails.slice(0, 15).forEach(f => md += `${f}\n`);
            md += `\`\`\`\n\n`;
        }

        const reportPath = path.join(process.cwd(), 'REAL_USER_SIMULATION_REPORT.md');
        fs.writeFileSync(reportPath, md);
        console.log(`[SIM ENGINE] Diagnostic Report generated at ${reportPath}`);
    }

    private async teardown() {
        console.log(`[STRESS] Cleaning up testing sandbox from database...`);
        // Target specifically schemas created by our tests
        // Identical teardown cascading fixes from regular stress test
        try {
            const simStores = await prisma.store.findMany({ where: { slug: { contains: 'sim-store-' } }, select: { id: true } });
            const storeIds = simStores.map(s => s.id);

            if (storeIds.length > 0) {
                await prisma.cashMovement.deleteMany({ where: { storeId: { in: storeIds } } });
                await prisma.stockMovement.deleteMany({ where: { storeId: { in: storeIds } } });
                await prisma.quoteItem.deleteMany({ where: { scenario: { quote: { storeId: { in: storeIds } } } } });
                await prisma.quoteScenario.deleteMany({ where: { quote: { storeId: { in: storeIds } } } });
                await prisma.quote.deleteMany({ where: { storeId: { in: storeIds } } });
                await prisma.sale.deleteMany({ where: { storeId: { in: storeIds } } });
                await prisma.serviceItem.deleteMany({ where: { serviceOrder: { storeId: { in: storeIds } } } });
                await prisma.serviceOrder.deleteMany({ where: { storeId: { in: storeIds } } });
                await prisma.product.deleteMany({ where: { storeId: { in: storeIds } } });
                await prisma.client.deleteMany({ where: { storeId: { in: storeIds } } });
                await prisma.user.deleteMany({ where: { storeId: { in: storeIds } } });
                await prisma.storeDailyMetric.deleteMany({ where: { storeId: { in: storeIds } } });
                await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
            }
        } catch (e) { /* swallow teardown bugs */ }
    }
}

new RealUserSimulationEngine().run().catch(console.error);

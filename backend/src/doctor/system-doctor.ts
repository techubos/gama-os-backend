import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import {
    INITIAL_HEALTH_SCORE,
    HEALTH_SCORE_EXCELLENT,
    HEALTH_SCORE_WARNING,
    USEFFECT_SCAN_LOOKAHEAD,
    PROMISE_CATCH_SCAN_LOOKAHEAD,
    SLOW_ENDPOINT_THRESHOLD_MS
} from '../constants.js';

const prisma = new PrismaClient();

interface DoctorFinding {
    layer: 'DATABASE' | 'API' | 'FRONTEND' | 'WORKERS';
    severity: 'CRITICAL' | 'WARNING' | 'INFO';
    problem: string;
    description: string;
    recommendation: string;
}

export class SystemDoctor {
    private findings: DoctorFinding[] = [];
    private healthScore = INITIAL_HEALTH_SCORE;

    public async run() {
        console.log('🩺 [SYSTEM DOCTOR] Starting automated diagnostic scan...\n');

        try {
            await this.scanDatabase();
            await this.scanApi();
            await this.scanFrontend();
            await this.scanWorkers();

            this.calculateScore();
            this.generateReport();
        } catch (error: any) {
            console.error('❌ [SYSTEM DOCTOR] Failed to complete scan:', error.message);
        } finally {
            await prisma.$disconnect();
        }
    }

    private async scanDatabase() {
        console.log('🔍 [DATABASE] Scanning for integrity issues...');

        // 1. Sales without Client
        const salesWithoutClient = await prisma.sale.count({ where: { clientId: null } });
        if (salesWithoutClient > 0) {
            this.addFinding('DATABASE', 'WARNING', 'Sales without Client linking',
                `${salesWithoutClient} Sales exist without an associated Client. While allowed in simple PDV flows, an excess may indicate missing client registrations or mapping bugs.`,
                'Review PDV endpoints to ensure client linking is preserved when required.');
        }

        // 2. Service Orders without Technician
        const osWithoutTech = await prisma.serviceOrder.count({ where: { technicianId: null } });
        if (osWithoutTech > 0) {
            this.addFinding('DATABASE', 'CRITICAL', 'Orphan Service Orders',
                `${osWithoutTech} Service Orders exist without an assigned Technician.`,
                'Ensure the frontend demands a technician selection before OS approval/execution.');
        }

        // 3. Quotes without items
        // Quotes -> QuoteScenario -> QuoteItem
        const emptyQuotes = await prisma.quote.count({
            where: {
                scenarios: { none: { items: { some: {} } } }
            }
        });
        if (emptyQuotes > 0) {
            this.addFinding('DATABASE', 'WARNING', 'Empty Quotes detected',
                `${emptyQuotes} Quotes exist without any items inside any of their scenarios.`,
                'Investigate Quote creation flow; quotes should ideally be created with at least one item, or garbage-collected if abandoned.');
        }

        // 4. Warranties without parent records
        const orphanWarranties = await prisma.warranty.count({
            where: { saleId: null, serviceOrderId: null }
        });
        if (orphanWarranties > 0) {
            this.addFinding('DATABASE', 'CRITICAL', 'Orphan Warranties',
                `${orphanWarranties} Warranties have neither a mapped Sale nor a Service Order.`,
                'Audit Warranty creation logic. A warranty must derive from an existing Sale or OS.');
        }

        // 5. Stock inconsistencies (Negative Stock)
        const negativeStock = await prisma.product.count({
            where: { stock: { lt: 0 } }
        });
        if (negativeStock > 0) {
            this.addFinding('DATABASE', 'CRITICAL', 'Negative Stock Inconsistency',
                `${negativeStock} Products have negative stock balances.`,
                'Audit Stock Movement transactions and PDV checkout flows to enforce stock quantity blocks.');
        }

        // 6. Duplicate Clients (same Document inside same Store)
        const duplicateClients = await prisma.client.groupBy({
            by: ['storeId', 'cpfCnpj'],
            having: { cpfCnpj: { _count: { gt: 1 } } },
            where: {
                AND: [
                    { cpfCnpj: { not: null } },
                    { cpfCnpj: { not: '' } }
                ]
            }
        });
        if (duplicateClients.length > 0) {
            this.addFinding('DATABASE', 'WARNING', 'Duplicate Clients Found',
                `Found ${duplicateClients.length} cases of duplicate CPF/CNPJ combinations within the same store.`,
                'Implement strict UNIQUE constraints or application-level validations during Client creation.');
        }

        // 7. Duplicate Products (same SKU inside same Store)
        const duplicateSkus = await prisma.product.groupBy({
            by: ['storeId', 'sku'],
            having: { sku: { _count: { gt: 1 } } },
            where: {
                AND: [
                    { sku: { not: null } },
                    { sku: { not: '' } }
                ]
            }
        });
        if (duplicateSkus.length > 0) {
            this.addFinding('DATABASE', 'CRITICAL', 'Duplicate Product SKUs',
                `Found ${duplicateSkus.length} cases of duplicate Product SKUs within the same store.`,
                'Ensure the frontend blocks adding a product with a pre-existing SKU for that store.');
        }
    }

    private async scanApi() {
        console.log('🔍 [API] Scanning routes and registry...');
        const modulesDir = path.resolve(__dirname, '../../src/modules');
        const appFile = path.resolve(__dirname, '../../src/app.ts');
        const registryFile = path.resolve(__dirname, '../../src/core/api-registry.ts');

        // 1. Check if global middleware is active in app.ts
        let hasGlobalRbac = false;
        let hasGlobalRateLimit = false;
        if (fs.existsSync(appFile)) {
            const appContent = fs.readFileSync(appFile, 'utf-8');
            if (appContent.includes('globalRbacMiddleware')) hasGlobalRbac = true;
            if (appContent.includes('storeRateLimiter')) hasGlobalRateLimit = true;
        }

        if (!hasGlobalRbac) {
            this.addFinding('API', 'CRITICAL', 'Global RBAC Disabled',
                'The globalRbacMiddleware is not active in app.ts. Routes may be exposed.',
                'Import and use globalRbacMiddleware in the main Express pipeline.');
        }

        // 2. Check Registry coverage
        let totalRoutes = 0;
        let unmappedRoutes = 0;

        if (fs.existsSync(modulesDir) && fs.existsSync(registryFile)) {
            const registryContent = fs.readFileSync(registryFile, 'utf-8');
            const files = this.getAllFiles(modulesDir, '.routes.ts');

            for (const file of files) {
                const content = fs.readFileSync(file, 'utf-8');
                const moduleMatch = file.match(/modules\/([^\/]+)/);
                const moduleName = moduleMatch ? moduleMatch[1] : '';

                // Heuristic: check if this module's prefix is in registry
                // Paths like /api/sales
                const prefix = `/api/${moduleName.replace('_', '-')}`;
                if (!registryContent.includes(prefix) && !file.includes('auth.routes.ts')) {
                    unmappedRoutes++;
                }
            }
        }

        if (unmappedRoutes > 0) {
            this.addFinding('API', 'WARNING', 'Unmapped Registry Modules',
                `Found ${unmappedRoutes} module route files that are not explicitly defined in api-registry.ts.`,
                'Ensure all active modules are registered in the API Registry for global RBAC to apply policies correctly.');
        }
    }

    private async scanFrontend() {
        console.log('🔍 [FRONTEND] Scanning React components...');
        const frontendDir = path.resolve(__dirname, '../../../../frontend/src');
        // Assuming /Users/gama/Desktop/Sistema/frontend/src based on standard monorepo placing from backend
        // Let's refine the path just in case
        const exactFrontendDir = path.resolve(process.cwd(), '../frontend/src');

        let missingUseEffectDeps = 0;
        let unhandledPromises = 0;

        if (fs.existsSync(exactFrontendDir)) {
            const files = this.getAllFiles(exactFrontendDir, '.tsx');
            for (const file of files) {
                const content = fs.readFileSync(file, 'utf-8');

                const lines = content.split('\n');
                for (let i = 0; i < lines.length; i++) {
                    const line = lines[i];

                    // 1. Check for useEffect loops (missing dependency array)
                    if ((line.includes('useEffect(') || line.includes('React.useEffect(')) && (line.includes('=>') || line.includes('function'))) {
                        let hasDeps = false;
                        // Scan next 40 lines for the closing deps array
                        for (let j = i; j < Math.min(i + USEFFECT_SCAN_LOOKAHEAD, lines.length); j++) {
                            const lookaheadLine = lines[j];
                            if (lookaheadLine.includes('}, [') ||
                                lookaheadLine.includes('], )') ||
                                lookaheadLine.includes('],)') ||
                                lookaheadLine.includes(']);')) {
                                hasDeps = true;
                                break;
                            }
                        }
                        if (!hasDeps) {
                            missingUseEffectDeps++;
                        }
                    }

                    // 2. Check for unhandled promises (ignoring dynamic imports)
                    if (line.includes('.then(') && !line.includes('dynamic(') && !line.includes('import(')) {
                        let hasCatch = false;
                        // Scan current and next 20 lines for .catch(
                        for (let j = i; j < Math.min(i + PROMISE_CATCH_SCAN_LOOKAHEAD, lines.length); j++) {
                            if (lines[j].includes('.catch(')) {
                                hasCatch = true;
                                break;
                            }
                        }
                        if (!hasCatch) {
                            unhandledPromises++;
                        }
                    }
                }
            }
        } else {
            console.log('⚠️ [FRONTEND] Directory not found, skipping frontend scan (expected at ' + exactFrontendDir + ')');
        }

        if (missingUseEffectDeps > 0) {
            this.addFinding('FRONTEND', 'CRITICAL', 'Potential React Render Loops',
                `Found ${missingUseEffectDeps} components with useEffect lacking a dependency array. This triggers on every render and usually leads to infinite loops.`,
                'Add empty array [] for mount-only or specific dependencies to all useEffect hooks.');
        }

        if (unhandledPromises > 0) {
            this.addFinding('FRONTEND', 'WARNING', 'Unhandled Promise Rejections',
                `Found ${unhandledPromises} components using .then() without .catch().`,
                'Always append .catch() to promise chains or use try/catch with async/await to prevent silent UI failures.');
        }
    }

    // Helper folder traversal
    private getAllFiles(dirPath: string, extension: string, arrayOfFiles: string[] = []): string[] {
        const files = fs.readdirSync(dirPath);
        for (const file of files) {
            const fullPath = path.join(dirPath, file);
            if (fs.statSync(fullPath).isDirectory()) {
                this.getAllFiles(fullPath, extension, arrayOfFiles);
            } else if (fullPath.endsWith(extension)) {
                arrayOfFiles.push(fullPath);
            }
        }
        return arrayOfFiles;
    }

    private async scanWorkers() {
        console.log('🔍 [WORKERS] Scanning Telemetry and Queues...');
        let failedJobs = 0;
        let queueConnectionError = false;

        try {
            // Lazy load or dynamically import Queue to avoid breaking if redis isn't running initially
            const { Queue } = require('bullmq');
            // Assuming local redis exists since backend requires it
            const warrantyQueue = new Queue('warranty-expiration', { connection: { host: 'localhost', port: 6379 } });
            const systemQueue = new Queue('system-jobs', { connection: { host: 'localhost', port: 6379 } });

            const wFailed = await warrantyQueue.getFailedCount();
            const sFailed = await systemQueue.getFailedCount();

            failedJobs = wFailed + sFailed;

            // Close connections cleanly
            await warrantyQueue.close();
            await systemQueue.close();
        } catch (e) {
            queueConnectionError = true;
        }

        if (queueConnectionError) {
            this.addFinding('WORKERS', 'INFO', 'Redis/BullMQ Unreachable',
                `Unable to connect to local Redis to read queue metrics. Ensure Redis is running if workers are handled locally.`,
                'Start redis-server and ensure BullMQ queues are active.');
        } else if (failedJobs > 0) {
            this.addFinding('WORKERS', 'CRITICAL', 'Failed Worker Jobs in BullMQ',
                `Detected ${failedJobs} failed jobs across system queues (warranty-expiration, system-jobs).`,
                'Inspect BullMQ logs or use a UI like Bull-Board to retry or debug failing jobs.');
        }

        // Assess Telemetry (Winston Logs)
        const logPaths = [
            path.resolve(process.cwd(), 'logs/error.log'),
            path.resolve(process.cwd(), 'logs/combined.log')
        ];

        // Logs are only generated in prod by our Winston config, so we analyze them if they persist
        let hasLogs = false;
        let slowEndpoints = 0;
        let tenantViolations = 0;

        for (const lp of logPaths) {
            if (fs.existsSync(lp)) {
                hasLogs = true;
                const content = fs.readFileSync(lp, 'utf-8');
                // Regex matches any entry signaling slow MS or tenant guards
                const lines = content.split('\n');
                for (const line of lines) {
                    if (line.includes('Tenant Guard Violation')) tenantViolations++;
                    if (line.match(/(\d{3,})\s*ms/) && parseInt(line.match(/(\d{3,})\s*ms/)?.[1] || '0') > SLOW_ENDPOINT_THRESHOLD_MS) {
                        slowEndpoints++;
                    }
                }
            }
        }

        if (!hasLogs) {
            this.addFinding('WORKERS', 'INFO', 'Telemetry Not Available',
                `Physical Winston logs (error.log, combined.log) were not found. This is expected in Development mode.`,
                'Run the application in NODE_ENV=production to enable telemetry tracking and run System Doctor again.');
        } else {
            if (slowEndpoints > 0) {
                this.addFinding('API', 'WARNING', 'Slow Endpoints Detected',
                    `Log analysis identified ${slowEndpoints} requests exceeding the 300ms threshold.`,
                    'Review API index structures or optimize payload sizes for the affected routes.');
            }
            if (tenantViolations > 0) {
                this.addFinding('API', 'CRITICAL', 'Tenant Guard Violations',
                    `Log analysis identified ${tenantViolations} cross-tenant query violations.`,
                    'Immediate investigation required. Ensure storeId mapping is strictly enforced on all queries.');
            }
        }
    }

    private addFinding(layer: 'DATABASE' | 'API' | 'FRONTEND' | 'WORKERS', severity: 'CRITICAL' | 'WARNING' | 'INFO', problem: string, description: string, recommendation: string) {
        this.findings.push({ layer, severity, problem, description, recommendation });
    }

    private calculateScore() {
        const penalties = {
            'CRITICAL': 10,
            'WARNING': 3,
            'INFO': 0
        };

        let malus = 0;
        for (const finding of this.findings) {
            malus += penalties[finding.severity];
        }

        this.healthScore = Math.max(0, INITIAL_HEALTH_SCORE - malus);
    }

    private generateReport() {
        const reportPath = path.resolve(process.cwd(), 'SYSTEM_DOCTOR_REPORT.md');
        let report = `# GAMA OS — SYSTEM STABILITY & HEALTH REPORT\n\n`;
        report += `**System Health Score:** ${this.healthScore}/100\n`;
        report += `**Generated:** ${new Date().toISOString()}\n\n`;

        if (this.healthScore >= HEALTH_SCORE_EXCELLENT) {
            report += `🟢 System is operating under Excellent limits.\n\n`;
        } else if (this.healthScore >= HEALTH_SCORE_WARNING) {
            report += `🟡 System is operating with Warnings. Degradation risks present.\n\n`;
        } else {
            report += `🔴 System is in Critical state. Immediate intervention required!\n\n`;
        }

        report += `## Diagnostic Findings\n\n`;

        if (this.findings.length === 0) {
            report += `*No issues detected! 🎉*\n`;
        } else {
            const layers = Array.from(new Set(this.findings.map(f => f.layer)));

            for (const layer of layers) {
                report += `### 🏢 Layer: ${layer}\n`;
                const layerFindings = this.findings.filter(f => f.layer === layer);

                for (const f of layerFindings) {
                    const icon = f.severity === 'CRITICAL' ? '🔥' : f.severity === 'WARNING' ? '⚠️' : 'ℹ️';
                    report += `- **${icon} [${f.severity}] ${f.problem}**\n`;
                    report += `  - *Detail:* ${f.description}\n`;
                    report += `  - *Fix:* ${f.recommendation}\n\n`;
                }
            }
        }

        fs.writeFileSync(reportPath, report);
        console.log(`\n🩺 [SYSTEM DOCTOR] Diagnosis Complete! Score: ${this.healthScore}/100.`);
        console.log(`📄 Report saved to: ${reportPath}`);
    }
}

// Execute if run directly
if (require.main === module) {
    const doctor = new SystemDoctor();
    doctor.run();
}

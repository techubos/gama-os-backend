// diag-app.ts
import { env } from './config/env.js';
import { logger } from './config/logger.js';

async function diag() {
    const modules = [
        './config/database.js',
        './config/redis.js',
        './monitoring/metrics.js',
        './modules/auth/auth.routes.js',
        './modules/clients/client.routes.js',
        './modules/service-orders/service-order.routes.js',
        './modules/sales/sale.routes.js',
        './modules/finances/finance.routes.js',
        './modules/employees/employee.routes.js',
        './modules/goals/goal.routes.js',
        './modules/quotes/quote.routes.js',
        './app.js'
    ];

    for (const mod of modules) {
        console.log(`[DIAG] importing ${mod}...`);
        try {
            await import(mod);
            console.log(`[DIAG] ${mod} OK`);
        } catch (e) {
            console.error(`[DIAG] ${mod} FAILED:`, e);
        }
    }
}

diag();

// diag-app-v2.ts
import { env } from './config/env.js';
import { logger } from './config/logger.js';

async function diag() {
    const modules = [
        'cookie-parser',
        'cors',
        'helmet',
        './middleware/rate-limit.js',
        './middleware/error-handler.js',
        './middleware/request-id.js',
        './middleware/request-logger.js',
        './modules/auth/auth.routes.js',
        './modules/clients/client.routes.js',
        './modules/service-orders/service-order.routes.js',
        './modules/service-orders/os-photo.routes.js',
        './modules/products/product.routes.js',
        './modules/card-machines/card-machine.routes.js',
        './modules/sales/sale.routes.js',
        './modules/cash-registers/cash-register.routes.js',
        './modules/finances/finance.routes.js',
        './modules/employees/employee.routes.js',
        './modules/goals/goal.routes.js',
        './modules/goals/team.routes.js',
        './modules/warranty_engine/warranty.routes.js',
        './modules/quotes/quote.routes.js',
        './modules/tasks/task.routes.js',
        './modules/audit/audit.routes.js',
        './modules/reports/report.routes.js',
        './modules/print/print.routes.js',
        './modules/stores/store.routes.js',
        './modules/upload/upload.routes.js',
        './modules/dashboard/dashboard.routes.js',
        './modules/crm/crm.routes.js',
        './system/monitor.service.js',
        './system/system.routes.js'
    ];

    for (const mod of modules) {
        console.log(`[DIAG-V2] importing ${mod}...`);
        try {
            await import(mod);
            console.log(`[DIAG-V2] ${mod} OK`);
        } catch (e) {
            console.error(`[DIAG-V2] ${mod} FAILED:`, e);
        }
    }
    console.log('[DIAG-V2] ALL MODULES LOADED SUCCESSFULLY');
}

diag();

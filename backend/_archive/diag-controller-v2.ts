// diag-controller-v2.ts
import { logger } from './config/logger.js';

async function test() {
    console.log('[DIAG-CTRL-V2] Starting...');
    
    console.log('[DIAG-CTRL-V2] Importing ReportsController from reports_engine...');
    await import('./modules/reports_engine/controllers/reports.controller.js');
    console.log('[DIAG-CTRL-V2] ReportsController OK');

    console.log('[DIAG-CTRL-V2] Importing report.routes from reports...');
    await import('./modules/reports_engine/report.routes.js');
    console.log('[DIAG-CTRL-V2] report.routes OK');

    console.log('[DIAG-CTRL-V2] SUCCESS');
}

test().catch(err => {
    console.error('[DIAG-CTRL-V2] Failed:', err);
});

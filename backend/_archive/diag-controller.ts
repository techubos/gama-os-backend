// diag-controller.ts
import { logger } from './config/logger.js';

async function test() {
    console.log('[DIAG-CTRL] Starting...');
    
    console.log('[DIAG-CTRL] Importing ReportsService from reports_engine...');
    await import('./modules/reports_engine/services/reports.service.js');
    console.log('[DIAG-CTRL] ReportsService OK');

    console.log('[DIAG-CTRL] Importing ReportsController from reports_engine...');
    await import('./modules/reports_engine/controllers/reports.controller.js');
    console.log('[DIAG-CTRL] ReportsController OK');
}

test().catch(err => {
    console.error('[DIAG-CTRL] Failed:', err);
});

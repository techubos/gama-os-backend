import { DatabaseHealthService } from './database-health.service.js';
import { ApiHealthService } from './api-health.service.js';
import { FinanceService } from '../modules/finances/finance.service.js';
import { WarrantyService } from '../modules/warranty_engine/services/warranty.service.js';
import { ReportService } from '../modules/reports_engine/services/reports.service.js';
// import { PdvServiceV2 } from '../modules/pdv_v2/pdv.service.js';
import { prisma } from '../config/database.js';
import { logger } from '../config/logger.js';

export class SystemHealthService {
    static async getFullHealth() {
        logger.info('>>> SYSTEM HEALTH CHECK STARTED');

        const store = await prisma.store.findFirst();
        const storeId = store?.id || '';

        const [database, api] = await Promise.all([
            DatabaseHealthService.check(storeId),
            ApiHealthService.check()
        ]);

        const moduleHealth: any = {};
        let modulesStatus: 'ok' | 'warning' | 'error' = 'ok';

        try {
            // Test FinanceService
            try {
                if (storeId) await FinanceService.listBankAccounts(storeId);
                moduleHealth.Finance = { status: 'ok' };
            } catch (e: any) {
                moduleHealth.Finance = { status: 'error', message: e.message };
                modulesStatus = 'error';
            }

            // Test WarrantyService (Consolidated)
            try {
                if (storeId) await WarrantyService.list(storeId);
                moduleHealth.Warranty = { status: 'ok' };
            } catch (e: any) {
                moduleHealth.Warranty = { status: 'error', message: e.message };
                modulesStatus = 'error';
            }

            // Test ReportService
            try {
                if (storeId) await ReportService.getOverview(
                    storeId,
                    new Date().toISOString(),
                    new Date().toISOString()
                );
                moduleHealth.Report = { status: 'ok' };
            } catch (e: any) {
                moduleHealth.Report = { status: 'error', message: e.message };
                modulesStatus = 'error';
            }

            // Test PdvV2Service (DEPRECATED)
            /*
            try {
                if (storeId) await prisma.sale.count({ where: { storeId } });
                moduleHealth.PdvV2 = { status: 'ok' };
            } catch (e: any) {
                moduleHealth.PdvV2 = { status: 'error', message: e.message };
                modulesStatus = 'error';
            }
            */

        } catch (error: any) {
            modulesStatus = 'error';
            logger.error('>>> MODULE HEALTH: Failed to fetch generic context', { error: error.message });
        }

        const isError = database.status === 'error' || api.status === 'error' || modulesStatus === 'error';
        const isWarning = database.status === 'warning' || api.status === 'warning' || (modulesStatus as string) === 'warning';
        const overallStatus = isError ? 'error' : (isWarning ? 'warning' : 'ok');

        return {
            status: overallStatus,
            apiHealth: api,
            databaseHealth: database,
            moduleHealth: {
                status: modulesStatus,
                results: moduleHealth
            },
            timestamp: new Date().toISOString()
        };
    }
}

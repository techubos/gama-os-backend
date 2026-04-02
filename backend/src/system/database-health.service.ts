import { prisma } from '../config/database.js';
import { logger } from '../config/logger.js';

export class DatabaseHealthService {
    static async check(storeId: string): Promise<{ status: 'ok' | 'warning' | 'error'; results: any }> {
        const results: any = {};
        const models = ['product', 'sale', 'client'];
        let status: 'ok' | 'warning' | 'error' = 'ok';

        for (const model of models) {
            const start = Date.now();
            try {
                // @ts-ignore - dynamic prisma call
                const count = await prisma[model].count({ where: { storeId } });
                const duration = Date.now() - start;

                results[model] = {
                    count,
                    latency: `${duration}ms`,
                    status: duration > 500 ? 'warning' : 'ok'
                };

                if (duration > 500 && status === 'ok') status = 'warning';
            } catch (error: any) {
                results[model] = {
                    error: error.message,
                    status: 'error'
                };
                status = 'error';
                logger.error(`>>> DATABASE HEALTH: Error checking ${model}`, { error: error.message });
            }
        }

        return {
            status,
            results
        };
    }
}

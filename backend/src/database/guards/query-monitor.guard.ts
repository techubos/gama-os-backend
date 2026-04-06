import { logger } from '../../config/logger.js';
import { SLOW_QUERY_THRESHOLD_GUARD_MS } from '../../constants.js';

export const queryMonitorGuard = {
    query: {
        $allModels: {
            async $allOperations({ model, operation, args, query }: any) {
                const start = Date.now();
                const result = await query(args);
                const duration = Date.now() - start;

                if (duration > SLOW_QUERY_THRESHOLD_GUARD_MS) {
                    logger.warn('⚠️ SLOW QUERY DETECTED', {
                        model,
                        action: operation,
                        duration: `${duration}ms`
                    });
                }

                return result;
            },
        },
    },
};

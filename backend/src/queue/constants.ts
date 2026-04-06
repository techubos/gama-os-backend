import Redis from 'ioredis';
import { env } from '../config/env.js';

export const QUEUE_NAME = 'system-queue';

// BullMQ requires maxRetriesPerRequest: null for blocking operations
const bullMqRedisOptions = {
    maxRetriesPerRequest: null,
    connectTimeout: 10000,
    retryStrategy(times: number) {
        const delay = Math.min(times * 50, 2000);
        return delay;
    },
    enableReadyCheck: true,
};

// Create a dedicated Redis connection for BullMQ
export const connection = new Redis(env.REDIS_URL || 'redis://localhost:6379', bullMqRedisOptions);

export enum JobType {
    METRICS_AGGREGATION = 'metrics-aggregation',
    CLEANUP_EXPIRED_TOKENS = 'cleanup-expired-tokens',
    REPORT_GENERATION = 'report-generation',
}

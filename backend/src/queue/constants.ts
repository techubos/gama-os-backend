import { redis } from '../config/redis.js';

export const QUEUE_NAME = 'system-queue';

// Use duplicate() to avoid sharing the main Redis connection
// BullMQ requires its own connection instance
export const connection = redis.duplicate();

export enum JobType {
    METRICS_AGGREGATION = 'metrics-aggregation',
    CLEANUP_EXPIRED_TOKENS = 'cleanup-expired-tokens',
    REPORT_GENERATION = 'report-generation',
}

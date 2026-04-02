import { redis } from '../config/redis.js';

export const QUEUE_NAME = 'system-queue';
export const connection = redis;

export enum JobType {
    METRICS_AGGREGATION = 'metrics-aggregation',
    CLEANUP_EXPIRED_TOKENS = 'cleanup-expired-tokens',
    REPORT_GENERATION = 'report-generation',
}

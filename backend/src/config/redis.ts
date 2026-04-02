import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

export const redis = new Redis(env.REDIS_URL || 'redis://localhost:6379', {
    maxRetriesPerRequest: null, // Required for BullMQ
    connectTimeout: 10000,
    retryStrategy(times) {
        const delay = Math.min(times * 100, 3000);
        return delay;
    },
});

redis.on('connect', () => {
    logger.info('Redis connected');
});

redis.on('error', (err) => {
    logger.error('Redis connection error', { error: err.message });
});

redis.on('close', () => {
    logger.warn('Redis connection closed');
});

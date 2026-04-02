import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { env } from '../config/env.js';

// BullMQ requires maxRetriesPerRequest to be null
const connection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
});

export const systemQueue = new Queue('system-jobs', {
    connection: connection as any,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: 'exponential',
            delay: 5000,
        },
        removeOnComplete: true,
        removeOnFail: false
    }
});

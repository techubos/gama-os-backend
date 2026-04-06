import { Queue } from 'bullmq';
import { redis } from '../config/redis.js';

export const systemQueue = new Queue('system-jobs', {
    connection: redis.duplicate() as any, // Duplicate to avoid sharing the main connection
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

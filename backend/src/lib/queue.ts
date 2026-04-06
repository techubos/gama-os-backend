import { Queue } from "bullmq";
import { redis } from "../config/redis.js";
import { logger } from "../config/logger.js";

/**
 * Centralized Redis connection for BullMQ queues (shared via config/redis.ts)
 */

// Use duplicate() for each queue to avoid sharing the main connection
const createQueueConnection = () => redis.duplicate();

// Redis connection for workers (exported for backward compatibility)
export const redisConnection = createQueueConnection();

/**
 * Fila de processamento de expiração de garantias
 */
export const warrantyQueue = new Queue("warranty-expiration", {
    connection: createQueueConnection() as any,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: 'exponential',
            delay: 1000,
        },
        removeOnComplete: true,
        removeOnFail: false,
    }
});

/**
 * Fila de expiração de trials
 */
export const trialQueue = new Queue("trial-expiration", {
    connection: createQueueConnection() as any,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: 'exponential',
            delay: 1000,
        },
        removeOnComplete: true,
        removeOnFail: false,
    }
});

/**
 * Fila de notificações de trial (D+3, D+7, etc)
 */
export const trialNotificationsQueue = new Queue("trial-notifications", {
    connection: createQueueConnection() as any,
    defaultJobOptions: {
        attempts: 2,
        backoff: {
            type: 'exponential',
            delay: 5000,
        },
        removeOnComplete: true,
        removeOnFail: false,
    }
});

logger.info('[REDIS] Conexão estabelecida e filas inicializadas.');

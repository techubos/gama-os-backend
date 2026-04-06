import { Queue } from "bullmq";
import Redis from "ioredis";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { REDIS_CONNECT_TIMEOUT_MS } from "../constants.js";

/**
 * BullMQ requires maxRetriesPerRequest: null for blocking operations
 */
const bullMqRedisOptions = {
    maxRetriesPerRequest: null,
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
    retryStrategy(times: number) {
        const delay = Math.min(times * 50, 2000);
        return delay;
    },
    enableReadyCheck: true,
};

// Create a dedicated Redis connection for BullMQ
const createBullMqConnection = () => new Redis(env.REDIS_URL || 'redis://localhost:6379', bullMqRedisOptions);

// Redis connection for workers (exported for backward compatibility)
export const redisConnection = createBullMqConnection();

/**
 * Fila de processamento de expiração de garantias
 */
export const warrantyQueue = new Queue("warranty-expiration", {
    connection: createBullMqConnection() as any,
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
    connection: createBullMqConnection() as any,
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
    connection: createBullMqConnection() as any,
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

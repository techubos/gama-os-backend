import { Queue } from "bullmq";
import IORedis from "ioredis";

/**
 * Conexão centralizada com o Redis para BullMQ e Rate Limiting
 */
export const redisConnection = new IORedis({
    host: process.env.REDIS_HOST || "localhost",
    port: parseInt(process.env.REDIS_PORT || "6379"),
    maxRetriesPerRequest: null, // Necessário para BullMQ
});

/**
 * Fila de processamento de expiração de garantias
 */
export const warrantyQueue = new Queue("warranty-expiration", {
    connection: redisConnection as any,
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

console.log('[REDIS] Conexão estabelecida e filas inicializadas.');

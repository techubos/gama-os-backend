import { redis } from '../config/redis.js';
import { logger } from '../config/logger.js';

export class StoreCacheService {
    private static readonly TTL_SECONDS = 300; // 5 min — era 60s, muito curto
    private static readonly PREFIX = 'store:data:';

    /**
     * Retrieve generic store data from Cache
     */
    static async get<T>(storeId: string, key: string): Promise<T | null> {
        try {
            const fullKey = `${this.PREFIX}${storeId}:${key}`;
            const cached = await redis.get(fullKey);

            if (cached) {
                return JSON.parse(cached) as T;
            }
            return null;
        } catch (error) {
            logger.error(`[StoreCache] Error fetching from cache for ${storeId}:${key}`, error);
            return null;
        }
    }

    /**
     * Set generic store data to Cache with 60s TTL
     */
    static async set(storeId: string, key: string, data: any): Promise<void> {
        try {
            const fullKey = `${this.PREFIX}${storeId}:${key}`;
            await redis.setex(fullKey, this.TTL_SECONDS, JSON.stringify(data));
        } catch (error) {
            logger.error(`[StoreCache] Error setting cache for ${storeId}:${key}`, error);
        }
    }

    /**
     * Invalidate specific store cache key
     */
    static async invalidate(storeId: string, key: string): Promise<void> {
        try {
            const fullKey = `${this.PREFIX}${storeId}:${key}`;
            await redis.del(fullKey);
        } catch (error) {
            logger.error(`[StoreCache] Error invalidating cache for ${storeId}:${key}`, error);
        }
    }

    /**
     * Clear all cached keys for a specific store
     */
    static async invalidateStore(storeId: string): Promise<void> {
        try {
            const pattern = `${this.PREFIX}${storeId}:*`;
            let cursor = '0';
            
            do {
                const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
                cursor = nextCursor;
                
                if (keys.length > 0) {
                    await redis.del(...keys);
                }
            } while (cursor !== '0');

        } catch (error) {
            logger.error(`[StoreCache] Error invalidating all cache for ${storeId}`, error);
        }
    }
}

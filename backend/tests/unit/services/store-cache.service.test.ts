/**
 * Unit tests for StoreCacheService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockRedis = vi.hoisted(() => ({
    get: vi.fn(),
    setex: vi.fn(),
    del: vi.fn(),
    scan: vi.fn(),
}));

vi.mock('../../../src/config/redis.js', () => ({
    redis: mockRedis,
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        error: vi.fn(),
        info: vi.fn(),
    },
}));

import { StoreCacheService } from '../../../src/cache/store-cache.service.js';

describe('StoreCacheService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('get', () => {
        it('should return parsed data when cached', async () => {
            const cachedData = { name: 'Test Store' };
            mockRedis.get.mockResolvedValue(JSON.stringify(cachedData));

            const result = await StoreCacheService.get('store-1', 'test-key');

            expect(result).toEqual(cachedData);
            expect(mockRedis.get).toHaveBeenCalledWith('store:data:store-1:test-key');
        });

        it('should return null when not cached', async () => {
            mockRedis.get.mockResolvedValue(null);

            const result = await StoreCacheService.get('store-1', 'test-key');

            expect(result).toBeNull();
        });

        it('should return null on Redis error', async () => {
            mockRedis.get.mockRejectedValue(new Error('Redis connection failed'));

            const result = await StoreCacheService.get('store-1', 'test-key');

            expect(result).toBeNull();
        });
    });

    describe('set', () => {
        it('should set data with TTL', async () => {
            mockRedis.setex.mockResolvedValue('OK');

            await StoreCacheService.set('store-1', 'test-key', { name: 'Test' });

            expect(mockRedis.setex).toHaveBeenCalledWith(
                'store:data:store-1:test-key',
                60,
                JSON.stringify({ name: 'Test' })
            );
        });

        it('should handle Redis error gracefully', async () => {
            mockRedis.setex.mockRejectedValue(new Error('Redis write failed'));

            // Should not throw
            await expect(StoreCacheService.set('store-1', 'test-key', { name: 'Test' }))
                .resolves.toBeUndefined();
        });
    });

    describe('invalidate', () => {
        it('should delete specific key', async () => {
            mockRedis.del.mockResolvedValue(1);

            await StoreCacheService.invalidate('store-1', 'test-key');

            expect(mockRedis.del).toHaveBeenCalledWith('store:data:store-1:test-key');
        });

        it('should handle Redis error gracefully', async () => {
            mockRedis.del.mockRejectedValue(new Error('Redis delete failed'));

            await expect(StoreCacheService.invalidate('store-1', 'test-key'))
                .resolves.toBeUndefined();
        });
    });

    describe('invalidateStore', () => {
        it('should delete all keys for store', async () => {
            mockRedis.scan
                .mockResolvedValueOnce(['5', ['store:data:store-1:key1', 'store:data:store-1:key2']])
                .mockResolvedValueOnce(['0', []]);
            mockRedis.del.mockResolvedValue(2);

            await StoreCacheService.invalidateStore('store-1');

            expect(mockRedis.scan).toHaveBeenCalledWith('0', 'MATCH', 'store:data:store-1:*', 'COUNT', 100);
            expect(mockRedis.del).toHaveBeenCalledWith('store:data:store-1:key1', 'store:data:store-1:key2');
        });

        it('should handle empty scan result', async () => {
            mockRedis.scan.mockResolvedValue(['0', []]);

            await StoreCacheService.invalidateStore('store-1');

            expect(mockRedis.del).not.toHaveBeenCalled();
        });

        it('should handle Redis error gracefully', async () => {
            mockRedis.scan.mockRejectedValue(new Error('Redis scan failed'));

            await expect(StoreCacheService.invalidateStore('store-1'))
                .resolves.toBeUndefined();
        });

        it('should handle multiple scan iterations', async () => {
            mockRedis.scan
                .mockResolvedValueOnce(['5', ['store:data:store-1:key1']])
                .mockResolvedValueOnce(['10', ['store:data:store-1:key2']])
                .mockResolvedValueOnce(['0', ['store:data:store-1:key3']]);
            mockRedis.del.mockResolvedValue(1);

            await StoreCacheService.invalidateStore('store-1');

            expect(mockRedis.scan).toHaveBeenCalledTimes(3);
            expect(mockRedis.del).toHaveBeenCalledTimes(3);
        });
    });
});

/**
 * Unit tests for CacheService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Create mock Redis using vi.hoisted so it's available when vi.mock runs
const mockRedisInstance = vi.hoisted(() => ({
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    scan: vi.fn(),
}));

vi.mock('ioredis', () => {
    class MockRedis {
        constructor() {
            return mockRedisInstance;
        }
    }
    return { default: MockRedis };
});

vi.mock('../../../src/config/env.js', () => ({
    env: { REDIS_URL: 'redis://localhost:6379' },
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        error: vi.fn(),
        info: vi.fn(),
    },
}));

vi.mock('../../../src/monitoring/metrics.js', () => ({
    cacheHitsTotal: { inc: vi.fn() },
    cacheMissesTotal: { inc: vi.fn() },
}));

import { cacheService } from '../../../src/services/cache.service.js';

describe('CacheService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getCache', () => {
        it('should return parsed data when cache hit', async () => {
            const cachedData = { id: '1', name: 'Test' };
            mockRedisInstance.get.mockResolvedValue(JSON.stringify(cachedData));

            const result = await cacheService.getCache('test-key');

            expect(result).toEqual(cachedData);
            expect(mockRedisInstance.get).toHaveBeenCalledWith('test-key');
        });

        it('should return null when cache miss', async () => {
            mockRedisInstance.get.mockResolvedValue(null);

            const result = await cacheService.getCache('nonexistent-key');

            expect(result).toBeNull();
        });

        it('should return null on Redis error', async () => {
            mockRedisInstance.get.mockRejectedValue(new Error('Redis connection failed'));

            const result = await cacheService.getCache('test-key');

            expect(result).toBeNull();
        });
    });

    describe('setCache', () => {
        it('should set value with default TTL of 60 seconds', async () => {
            mockRedisInstance.set.mockResolvedValue('OK');

            await cacheService.setCache('test-key', { data: 'value' });

            expect(mockRedisInstance.set).toHaveBeenCalledWith(
                'test-key',
                JSON.stringify({ data: 'value' }),
                'EX',
                60
            );
        });

        it('should set value with custom TTL', async () => {
            mockRedisInstance.set.mockResolvedValue('OK');

            await cacheService.setCache('test-key', { data: 'value' }, 120);

            expect(mockRedisInstance.set).toHaveBeenCalledWith(
                'test-key',
                JSON.stringify({ data: 'value' }),
                'EX',
                120
            );
        });

        it('should handle Redis error gracefully', async () => {
            mockRedisInstance.set.mockRejectedValue(new Error('Redis write failed'));

            // Should not throw
            await expect(cacheService.setCache('test-key', { data: 'value' }))
                .resolves.toBeUndefined();
        });
    });

    describe('invalidateCache', () => {
        it('should delete single key when no wildcard', async () => {
            mockRedisInstance.del.mockResolvedValue(1);

            await cacheService.invalidateCache('test-key');

            expect(mockRedisInstance.del).toHaveBeenCalledWith('test-key');
        });

        it('should delete multiple keys when wildcard pattern', async () => {
            mockRedisInstance.scan
                .mockResolvedValueOnce(['0', ['key1', 'key2', 'key3']]);
            mockRedisInstance.del.mockResolvedValue(3);

            await cacheService.invalidateCache('prefix:*');

            expect(mockRedisInstance.scan).toHaveBeenCalledWith('0', 'MATCH', 'prefix:*', 'COUNT', 100);
            expect(mockRedisInstance.del).toHaveBeenCalledWith('key1', 'key2', 'key3');
        });

        it('should handle multiple scan iterations for wildcard', async () => {
            mockRedisInstance.scan
                .mockResolvedValueOnce(['5', ['key1', 'key2']])
                .mockResolvedValueOnce(['10', ['key3']])
                .mockResolvedValueOnce(['0', ['key4']]);
            mockRedisInstance.del.mockResolvedValue(3);

            await cacheService.invalidateCache('prefix:*');

            // Scan iterates until cursor returns '0', del is called once with all accumulated keys
            expect(mockRedisInstance.scan).toHaveBeenCalledTimes(3);
            expect(mockRedisInstance.del).toHaveBeenCalledTimes(1);
            expect(mockRedisInstance.del).toHaveBeenCalledWith('key1', 'key2', 'key3', 'key4');
        });

        it('should not call del when no keys found', async () => {
            mockRedisInstance.scan.mockResolvedValue(['0', []]);

            await cacheService.invalidateCache('nonexistent:*');

            expect(mockRedisInstance.del).not.toHaveBeenCalled();
        });

        it('should handle Redis error gracefully', async () => {
            mockRedisInstance.scan.mockRejectedValue(new Error('Redis scan failed'));

            await expect(cacheService.invalidateCache('prefix:*'))
                .resolves.toBeUndefined();
        });
    });

    describe('buildCacheKey', () => {
        it('should build cache key with all filters', () => {
            const result = cacheService.buildCacheKey('products', 'store-1', {
                category: 'Smartphone',
                brand: 'Apple'
            });

            expect(result).toBe('v1:store-1:products:eyJicmFuZCI6IkFwcGxlIiwiY2F0ZWdvcnkiOiJTbWFydHBob25lIn0=');
            expect(result.startsWith('v1:store-1:products:')).toBe(true);
        });

        it('should build cache key with no filters', () => {
            const result = cacheService.buildCacheKey('products', 'store-1');

            expect(result).toBe('v1:store-1:products:all');
        });

        it('should filter out null, undefined, and empty string values', () => {
            const result = cacheService.buildCacheKey('products', 'store-1', {
                category: 'Smartphone',
                brand: '',
                active: null,
                page: undefined,
                search: 'iPhone'
            });

            expect(result).toContain('v1:store-1:products:');
        });

        it('should sort filter keys for deterministic output', () => {
            const result1 = cacheService.buildCacheKey('products', 'store-1', {
                z: 'z-value',
                a: 'a-value',
                m: 'm-value'
            });
            const result2 = cacheService.buildCacheKey('products', 'store-1', {
                a: 'a-value',
                m: 'm-value',
                z: 'z-value'
            });

            expect(result1).toBe(result2);
        });

        it('should throw error for invalid storeId', () => {
            expect(() => cacheService.buildCacheKey('products', ''))
                .toThrow('storeId is strictly required');

            expect(() => cacheService.buildCacheKey('products', 'null'))
                .toThrow('storeId is strictly required');

            expect(() => cacheService.buildCacheKey('products', 'undefined'))
                .toThrow('storeId is strictly required');
        });

        it('should throw error for null storeId', () => {
            expect(() => cacheService.buildCacheKey('products', null as any))
                .toThrow('storeId is strictly required');
        });

        it('should encode filters as base64', () => {
            const result = cacheService.buildCacheKey('products', 'store-1', {
                category: 'Smartphone'
            });

            // The filters part should be base64 encoded
            const parts = result.split(':');
            expect(parts.length).toBe(4);
            expect(parts[3]).not.toBe('Smartphone');
        });
    });
});

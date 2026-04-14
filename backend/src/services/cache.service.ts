import { redis } from '../config/redis.js';
import { logger } from '../config/logger.js';
import { cacheHitsTotal, cacheMissesTotal } from '../monitoring/metrics.js';

const LOCK_TTL_SECONDS = 10;
const LOCK_SUFFIX = ':lock';

class CacheService {
    /**
     * Recupera um valor do cache
     */
    async getCache<T>(key: string): Promise<T | null> {
        try {
            const data = await redis.get(key);

            if (data) {
                cacheHitsTotal.inc();
                return JSON.parse(data);
            }

            cacheMissesTotal.inc();
            return null;
        } catch (error) {
            logger.error(`[CacheService] Erro ao buscar chave ${key}:`, error);
            return null;
        }
    }

    /**
     * Define um valor no cache com TTL (padrão 60s)
     */
    async setCache(key: string, value: any, ttl: number = 60): Promise<void> {
        try {
            await redis.set(key, JSON.stringify(value), 'EX', ttl);
        } catch (error) {
            logger.error(`[CacheService] Erro ao salvar chave ${key}:`, error);
        }
    }

    /**
     * Get-or-set com stampede prevention via Redis lock.
     * Só uma requisição recalcula o cache; as demais esperam o resultado.
     * TTL maior (5-15min) para evitar refresh frequente.
     */
    async getOrSet<T>(key: string, factory: () => Promise<T>, ttl: number = 300): Promise<T> {
        // 1. Tenta cache
        const cached = await this.getCache<T>(key);
        if (cached !== null) return cached;

        // 2. Tenta acquire lock
        const lockKey = key + LOCK_SUFFIX;
        const lockAcquired = await redis.set(lockKey, '1', 'EX', LOCK_TTL_SECONDS, 'NX');

        if (lockAcquired) {
            try {
                // 3. Singleton: só quem acquired o lock recalcula
                const value = await factory();
                await this.setCache(key, value, ttl);
                return value;
            } finally {
                await redis.del(lockKey);
            }
        } else {
            // 4. Não conseguiu lock: espera e retrya cache
            await new Promise(resolve => setTimeout(resolve, 100));
            const retry = await this.getCache<T>(key);
            if (retry !== null) return retry;

            // Lock expirou sem cache hit: tenta novamente
            return this.getOrSet(key, factory, ttl);
            }
    }

    /**
     * Invalida uma única chave ou um padrão
     * Usa SCAN ao invés de KEYS para evitar bloqueio do Redis
     */
    async invalidateCache(key: string): Promise<void> {
        try {
            if (key.includes('*')) {
                // SCAN é não-bloqueante ao contrário de KEYS
                // Itera com cursor até encontrar todas as chaves匹配padrão
                const keysToDelete: string[] = [];
                let cursor = '0';

                do {
                    const [nextCursor, foundKeys] = await redis.scan(
                        cursor,
                        'MATCH',
                        key,
                        'COUNT',
                        100 // Processa em lotes de 100
                    );
                    cursor = nextCursor;
                    keysToDelete.push(...foundKeys);
                } while (cursor !== '0');

                if (keysToDelete.length > 0) {
                    await redis.del(...keysToDelete);
                }
            } else {
                await redis.del(key);
            }
        } catch (error) {
            logger.error(`[CacheService] Erro ao invalidar chave ${key}:`, error);
        }
    }

    /**
     * Helper central para garantir chaves de cache previsíveis e seguras
     * à prova de multi-tenant e poluição de ordenação.
     */
    buildCacheKey(moduleName: string, storeId: string, filters: Record<string, any> = {}): string {
        if (!storeId || typeof storeId !== 'string' || storeId.trim() === '' || storeId === 'undefined' || storeId === 'null') {
            logger.error(`[CacheService] ERRO CRÍTICO: Tentativa de gerar chave de cache com storeId INVÁLIDO (${storeId}) no módulo ${moduleName}`);
            throw new Error(`[CacheService] CRITICAL: storeId is strictly required and must be a valid string for caching in module ${moduleName}`);
        }

        // Limpar objetos nulos, undefined ou strings vazias
        const cleanFilters: Record<string, any> = {};
        for (const [key, value] of Object.entries(filters)) {
            if (value !== undefined && value !== null && value !== '') {
                cleanFilters[key] = value;
            }
        }

        // Ordenar as chaves garantindo determinismo
        const sortedKeys = Object.keys(cleanFilters).sort();
        const sortedFilters: Record<string, any> = {};
        for (const key of sortedKeys) {
            sortedFilters[key] = cleanFilters[key];
        }

        const serializedFilters = Object.keys(sortedFilters).length > 0
            ? Buffer.from(JSON.stringify(sortedFilters)).toString('base64')
            : 'all';

        // Padrão v1:{storeId}:{module}:{filters} permite invalidar tudo de uma loja facilmente
        return `v1:${storeId}:${moduleName}:${serializedFilters}`;
    }
}

export const cacheService = new CacheService();

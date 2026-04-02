import Redis from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { cacheHitsTotal, cacheMissesTotal } from '../monitoring/metrics.js';

class CacheService {
    private redis: Redis;

    constructor() {
        this.redis = new Redis(env.REDIS_URL);
    }

    /**
     * Recupera um valor do cache
     */
    async getCache<T>(key: string): Promise<T | null> {
        try {
            const data = await this.redis.get(key);

            if (data) {
                cacheHitsTotal.inc();
                return JSON.parse(data);
            }

            cacheMissesTotal.inc();
            return null;
        } catch (error) {
            console.error(`[CacheService] Erro ao buscar chave ${key}:`, error);
            return null;
        }
    }

    /**
     * Define um valor no cache com TTL (padrão 60s)
     */
    async setCache(key: string, value: any, ttl: number = 60): Promise<void> {
        try {
            await this.redis.set(key, JSON.stringify(value), 'EX', ttl);
        } catch (error) {
            console.error(`[CacheService] Erro ao salvar chave ${key}:`, error);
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
                    const [nextCursor, foundKeys] = await this.redis.scan(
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
                    await this.redis.del(...keysToDelete);
                }
            } else {
                await this.redis.del(key);
            }
        } catch (error) {
            console.error(`[CacheService] Erro ao invalidar chave ${key}:`, error);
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

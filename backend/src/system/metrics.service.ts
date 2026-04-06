import os from 'os';
import { redis } from '../config/redis.js';
import { SLOW_REQUEST_THRESHOLD_MS, MAX_RECENT_ERRORS, MAX_RECENT_SLOW_QUERIES } from '../constants.js';

export interface SlowQuery {
    model: string;
    action: string;
    duration: number;
    timestamp: string;
}

export interface ApiError {
    route: string;
    method: string;
    status: number;
    timestamp: string;
}

export interface SystemMetrics {
    totalRequests: number;
    slowRequests: number;
    errors: number;
    totalDuration: number;
    slowQueriesCount: number;
    tenantGuardViolations: number;
    recentSlowQueries: SlowQuery[];
    recentErrors: ApiError[];
}

// Redis keys for distributed metrics
const METRICS_KEY = 'system:metrics:';
const SLOW_QUERIES_KEY = 'system:metrics:slow-queries:';
const RECENT_ERRORS_KEY = 'system:metrics:recent-errors:';

class MetricsService {
    // In-memory buffer for high-throughput metrics, flushed to Redis periodically
    private metrics: SystemMetrics = {
        totalRequests: 0,
        slowRequests: 0,
        errors: 0,
        totalDuration: 0,
        slowQueriesCount: 0,
        tenantGuardViolations: 0,
        recentSlowQueries: [],
        recentErrors: [],
    };

    private flushInterval: NodeJS.Timeout | null = null;
    private lastFlushTime = Date.now();

    constructor() {
        // Periodically flush metrics to Redis for distributed sharing
        this.flushInterval = setInterval(() => this.flushToRedis(), 60000);
    }

    private async flushToRedis(): Promise<void> {
        try {
            const now = Date.now();
            const elapsed = now - this.lastFlushTime;

            if (elapsed < 10000) return; // Skip if less than 10s since last flush

            // Atomic increment using Redis
            const incr = redis.pipeline();
            incr.incrby(METRICS_KEY + 'totalRequests', this.metrics.totalRequests);
            incr.incrby(METRICS_KEY + 'slowRequests', this.metrics.slowRequests);
            incr.incrby(METRICS_KEY + 'errors', this.metrics.errors);
            incr.incrby(METRICS_KEY + 'totalDuration', Math.round(this.metrics.totalDuration));
            incr.incrby(METRICS_KEY + 'slowQueriesCount', this.metrics.slowQueriesCount);
            incr.incrby(METRICS_KEY + 'tenantGuardViolations', this.metrics.tenantGuardViolations);
            await incr.exec();

            this.lastFlushTime = now;
        } catch (error) {
            // Silently fail - metrics are not critical path
        }
    }

    async recordRequest(duration: number, statusCode: number, route: string, method: string) {
        this.metrics.totalRequests++;
        this.metrics.totalDuration += duration;

        if (duration > SLOW_REQUEST_THRESHOLD_MS) {
            this.metrics.slowRequests++;
        }

        if (statusCode >= 500) {
            this.metrics.errors++;
            this.metrics.recentErrors.unshift({
                route,
                method,
                status: statusCode,
                timestamp: new Date().toISOString(),
            });

            if (this.metrics.recentErrors.length > MAX_RECENT_ERRORS) {
                this.metrics.recentErrors.pop();
            }
        }
    }

    async recordSlowQuery(model: string, action: string, duration: number) {
        this.metrics.slowQueriesCount++;
        this.metrics.recentSlowQueries.unshift({
            model,
            action,
            duration,
            timestamp: new Date().toISOString(),
        });

        if (this.metrics.recentSlowQueries.length > MAX_RECENT_SLOW_QUERIES) {
            this.metrics.recentSlowQueries.pop();
        }
    }

    async recordTenantViolation() {
        this.metrics.tenantGuardViolations++;
    }

    async getMetrics() {
        // For distributed metrics, aggregate Redis data with local buffer
        try {
            const redisData = await redis.mget(
                METRICS_KEY + 'totalRequests',
                METRICS_KEY + 'slowRequests',
                METRICS_KEY + 'errors',
                METRICS_KEY + 'totalDuration',
                METRICS_KEY + 'slowQueriesCount',
                METRICS_KEY + 'tenantGuardViolations'
            );

            const redisTotal = parseInt(redisData[0] || '0');
            const redisSlow = parseInt(redisData[1] || '0');
            const redisErrors = parseInt(redisData[2] || '0');
            const redisDuration = parseInt(redisData[3] || '0');
            const redisSlowQueries = parseInt(redisData[4] || '0');
            const redisViolations = parseInt(redisData[5] || '0');

            // Combine local buffer with Redis aggregated values
            const totalRequests = redisTotal + this.metrics.totalRequests;
            const totalDuration = redisDuration + this.metrics.totalDuration;

            const avgResponseTime = totalRequests > 0
                ? Math.round(totalDuration / totalRequests)
                : 0;

            return {
                totalRequests,
                slowRequests: redisSlow + this.metrics.slowRequests,
                errors: redisErrors + this.metrics.errors,
                averageResponseTime: avgResponseTime,
                slowQueriesCount: redisSlowQueries + this.metrics.slowQueriesCount,
                tenantGuardViolations: redisViolations + this.metrics.tenantGuardViolations,
                recentSlowQueries: this.metrics.recentSlowQueries,
                recentErrors: this.metrics.recentErrors,
            };
        } catch {
            // Fallback to local-only if Redis fails
            const avgResponseTime = this.metrics.totalRequests > 0
                ? Math.round(this.metrics.totalDuration / this.metrics.totalRequests)
                : 0;

            return {
                ...this.metrics,
                averageResponseTime: avgResponseTime,
            };
        }
    }

    getRecentSlowQueries() {
        return this.metrics.recentSlowQueries;
    }

    getRecentErrors() {
        return this.metrics.recentErrors;
    }

    getLoad() {
        const uptime = os.uptime();
        const loadAvg = os.loadavg(); // [1m, 5m, 15m]
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const usedMem = totalMem - freeMem;

        return {
            uptime: Math.round(uptime),
            cpuLoad: loadAvg,
            memory: {
                total: Math.round(totalMem / 1024 / 1024), // MB
                used: Math.round(usedMem / 1024 / 1024),
                free: Math.round(freeMem / 1024 / 1024),
                percent: Math.round((usedMem / totalMem) * 100),
            },
            platform: os.platform(),
            arch: os.arch(),
            cpus: os.cpus().length,
        };
    }
}

export const metricsService = new MetricsService();

import os from 'os';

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

class MetricsService {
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

    recordRequest(duration: number, statusCode: number, route: string, method: string) {
        this.metrics.totalRequests++;
        this.metrics.totalDuration += duration;

        if (duration > 500) {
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

            if (this.metrics.recentErrors.length > 50) {
                this.metrics.recentErrors.pop();
            }
        }
    }

    recordSlowQuery(model: string, action: string, duration: number) {
        this.metrics.slowQueriesCount++;
        this.metrics.recentSlowQueries.unshift({
            model,
            action,
            duration,
            timestamp: new Date().toISOString(),
        });

        if (this.metrics.recentSlowQueries.length > 50) {
            this.metrics.recentSlowQueries.pop();
        }
    }

    recordTenantViolation() {
        this.metrics.tenantGuardViolations++;
    }

    getMetrics() {
        const avgResponseTime = this.metrics.totalRequests > 0
            ? Math.round(this.metrics.totalDuration / this.metrics.totalRequests)
            : 0;

        return {
            ...this.metrics,
            averageResponseTime: avgResponseTime,
        };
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

/**
 * Unit tests for MetricsService
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { metricsService } from '../../../src/system/metrics.service.js';

describe('MetricsService', () => {
    beforeEach(() => {
        // Get initial state before each test to measure deltas
    });

    describe('recordRequest', () => {
        it('should increment totalRequests', () => {
            const initialMetrics = metricsService.getMetrics();
            const initialRequests = initialMetrics.totalRequests;

            metricsService.recordRequest(100, 200, '/api/test1', 'GET');
            metricsService.recordRequest(200, 200, '/api/test2', 'GET');

            const metrics = metricsService.getMetrics();
            expect(metrics.totalRequests).toBe(initialRequests + 2);
        });

        it('should track totalDuration', () => {
            const initialMetrics = metricsService.getMetrics();
            const initialDuration = initialMetrics.totalDuration;

            metricsService.recordRequest(100, 200, '/api/test3', 'GET');
            metricsService.recordRequest(200, 200, '/api/test4', 'GET');

            const metrics = metricsService.getMetrics();
            expect(metrics.totalDuration).toBe(initialDuration + 300);
        });

        it('should calculate average response time', () => {
            const initialMetrics = metricsService.getMetrics();
            const initialRequests = initialMetrics.totalRequests;
            const initialDuration = initialMetrics.totalDuration;

            metricsService.recordRequest(100, 200, '/api/test5', 'GET');
            metricsService.recordRequest(200, 200, '/api/test6', 'GET');

            const metrics = metricsService.getMetrics();
            // New average = (initialDuration + 300) / (initialRequests + 2)
            const expectedAvg = Math.round((initialDuration + 300) / (initialRequests + 2));
            expect(metrics.averageResponseTime).toBe(expectedAvg);
        });

        it('should count slow requests (>500ms)', () => {
            const initialMetrics = metricsService.getMetrics();
            const initialSlow = initialMetrics.slowRequests;

            metricsService.recordRequest(100, 200, '/api/test7', 'GET');
            metricsService.recordRequest(600, 200, '/api/test8', 'GET');
            metricsService.recordRequest(700, 200, '/api/test9', 'GET');

            const metrics = metricsService.getMetrics();
            expect(metrics.slowRequests).toBe(initialSlow + 2);
        });

        it('should count errors (>=500 status)', () => {
            const initialMetrics = metricsService.getMetrics();
            const initialErrors = initialMetrics.errors;

            metricsService.recordRequest(100, 200, '/api/test10', 'GET');
            metricsService.recordRequest(100, 500, '/api/test11', 'GET');
            metricsService.recordRequest(100, 503, '/api/test12', 'GET');

            const metrics = metricsService.getMetrics();
            expect(metrics.errors).toBe(initialErrors + 2);
        });

        it('should not count 4xx as errors', () => {
            const initialMetrics = metricsService.getMetrics();
            const initialErrors = initialMetrics.errors;

            metricsService.recordRequest(100, 404, '/api/test13', 'GET');
            metricsService.recordRequest(100, 401, '/api/test14', 'GET');

            const metrics = metricsService.getMetrics();
            expect(metrics.errors).toBe(initialErrors);
        });

        it('should track recent errors', () => {
            const initialLength = metricsService.getMetrics().recentErrors.length;

            metricsService.recordRequest(100, 500, '/api/test15', 'GET');
            metricsService.recordRequest(100, 500, '/api/test16', 'POST');

            const metrics = metricsService.getMetrics();
            expect(metrics.recentErrors.length).toBe(initialLength + 2);
            // Most recent error should be first
            expect(metrics.recentErrors[0].route).toBe('/api/test16');
            expect(metrics.recentErrors[0].status).toBe(500);
        });
    });

    describe('recordSlowQuery', () => {
        it('should increment slowQueriesCount', () => {
            const initialMetrics = metricsService.getMetrics();
            const initialCount = initialMetrics.slowQueriesCount;

            metricsService.recordSlowQuery('product', 'findMany', 600);
            metricsService.recordSlowQuery('sale', 'findUnique', 700);

            const metrics = metricsService.getMetrics();
            expect(metrics.slowQueriesCount).toBe(initialCount + 2);
        });

        it('should track recent slow queries', () => {
            const initialLength = metricsService.getMetrics().recentSlowQueries.length;

            metricsService.recordSlowQuery('product', 'findMany', 600);

            const queries = metricsService.getRecentSlowQueries();
            expect(queries.length).toBe(initialLength + 1);
            expect(queries[0].model).toBe('product');
            expect(queries[0].action).toBe('findMany');
            expect(queries[0].duration).toBe(600);
        });
    });

    describe('recordTenantViolation', () => {
        it('should increment tenantGuardViolations', () => {
            const initialMetrics = metricsService.getMetrics();
            const initialCount = initialMetrics.tenantGuardViolations;

            metricsService.recordTenantViolation();
            metricsService.recordTenantViolation();

            const metrics = metricsService.getMetrics();
            expect(metrics.tenantGuardViolations).toBe(initialCount + 2);
        });
    });

    describe('getLoad', () => {
        it('should return system load information', () => {
            const load = metricsService.getLoad();

            expect(load.uptime).toBeGreaterThan(0);
            expect(load.cpuLoad).toBeInstanceOf(Array);
            expect(load.cpuLoad.length).toBe(3); // 1m, 5m, 15m
            expect(load.memory).toBeDefined();
            expect(load.memory.total).toBeGreaterThan(0);
            expect(load.platform).toBeDefined();
            expect(load.arch).toBeDefined();
            expect(load.cpus).toBeGreaterThan(0);
        });

        it('should calculate memory percent', () => {
            const load = metricsService.getLoad();

            expect(load.memory.percent).toBeGreaterThanOrEqual(0);
            expect(load.memory.percent).toBeLessThanOrEqual(100);
        });

        it('should have memory used + free = total', () => {
            const load = metricsService.getLoad();

            // Allow for small rounding differences
            const diff = Math.abs(load.memory.total - load.memory.used - load.memory.free);
            expect(diff).toBeLessThan(2); // Within 2MB tolerance
        });
    });

    describe('getMetrics', () => {
        it('should return all metrics properties', () => {
            const metrics = metricsService.getMetrics();

            expect(metrics.totalRequests).toBeDefined();
            expect(metrics.slowRequests).toBeDefined();
            expect(metrics.errors).toBeDefined();
            expect(metrics.totalDuration).toBeDefined();
            expect(metrics.slowQueriesCount).toBeDefined();
            expect(metrics.tenantGuardViolations).toBeDefined();
            expect(metrics.recentSlowQueries).toBeDefined();
            expect(metrics.recentErrors).toBeDefined();
            expect(metrics.averageResponseTime).toBeDefined();
        });
    });

    describe('getRecentSlowQueries', () => {
        it('should return slow queries in order', () => {
            const initialLength = metricsService.getRecentSlowQueries().length;

            metricsService.recordSlowQuery('model1', 'action1', 100);
            metricsService.recordSlowQuery('model2', 'action2', 200);

            const queries = metricsService.getRecentSlowQueries();
            // Most recent should be first
            expect(queries[0].model).toBe('model2');
            expect(queries[0].duration).toBe(200);
        });
    });

    describe('getRecentErrors', () => {
        it('should return errors in order', () => {
            metricsService.recordRequest(100, 500, '/api/error1', 'GET');
            metricsService.recordRequest(100, 500, '/api/error2', 'GET');

            const errors = metricsService.getRecentErrors();
            // Most recent should be first
            expect(errors[0].route).toBe('/api/error2');
            expect(errors[0].status).toBe(500);
        });
    });
});

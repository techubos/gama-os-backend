import { Request, Response } from 'express';
import { HealthService } from './health.service.js';
import { metricsService } from './metrics.service.js';
import { logger } from '../config/logger.js';

export class SystemController {
    static async getHealth(_req: Request, res: Response) {
        try {
            const health = await HealthService.getSystemHealth();
            res.json(health);
        } catch (error: any) {
            logger.error('>>> SYSTEM BRAIN: Error fetching health', { error: error.message });
            res.status(500).json({ status: 'error', message: error.message });
        }
    }

    static async getMetrics(_req: Request, res: Response) {
        try {
            const metrics = metricsService.getMetrics();
            res.json(metrics);
        } catch (error: any) {
            logger.error('>>> SYSTEM BRAIN: Error fetching metrics', { error: error.message });
            res.status(500).json({ status: 'error', message: error.message });
        }
    }

    static async getSlowQueries(_req: Request, res: Response) {
        try {
            const slowQueries = metricsService.getRecentSlowQueries();
            res.json(slowQueries);
        } catch (error: any) {
            logger.error('>>> SYSTEM BRAIN: Error fetching slow queries', { error: error.message });
            res.status(500).json({ status: 'error', message: error.message });
        }
    }

    static async getErrors(_req: Request, res: Response) {
        try {
            const errors = metricsService.getRecentErrors();
            res.json(errors);
        } catch (error: any) {
            logger.error('>>> SYSTEM BRAIN: Error fetching errors', { error: error.message });
            res.status(500).json({ status: 'error', message: error.message });
        }
    }

    static async getPerformance(_req: Request, res: Response) {
        try {
            const metrics = await metricsService.getMetrics();
            const load = metricsService.getLoad();
            const slowQueries = metricsService.getRecentSlowQueries();

            res.json({
                status: 'online',
                timestamp: new Date().toISOString(),
                serverLoad: load,
                apiMetrics: {
                    totalRequests: metrics.totalRequests,
                    slowRequests: metrics.slowRequests,
                    errorRate: metrics.totalRequests > 0 ? (metrics.errors / metrics.totalRequests) * 100 : 0,
                    averageResponseTime: metrics.averageResponseTime,
                    totalErrors: metrics.errors,
                    tenantViolations: metrics.tenantGuardViolations
                },
                topSlowQueries: slowQueries.slice(0, 10) // Only top 10
            });
        } catch (error: any) {
            logger.error('>>> SYSTEM BRAIN: Error fetching performance data', { error: error.message });
            res.status(500).json({ status: 'error', message: error.message });
        }
    }
}

/**
 * Unit tests for AuditController
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockAuditService = vi.hoisted(() => ({
    list: vi.fn(),
    getCritical: vi.fn(),
    getByUser: vi.fn(),
    getDashboardStats: vi.fn(),
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: mockAuditService,
}));

import { AuditController } from '../../../src/modules/audit/audit.controller.js';
import { Request, Response, NextFunction } from 'express';

describe('AuditController', () => {
    let mockRequest: Partial<Request>;
    let mockResponse: Partial<Response>;
    let mockNext: NextFunction;

    beforeEach(() => {
        vi.clearAllMocks();
        mockRequest = {
            body: {},
            query: {},
            params: {},
            storeId: 'store-1',
        };
        mockResponse = {
            json: vi.fn().mockReturnThis(),
            status: vi.fn().mockReturnThis(),
        };
        mockNext = vi.fn();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('list', () => {
        it('should list audit logs', async () => {
            const mockResult = { items: [], total: 0 };
            mockAuditService.list.mockResolvedValue(mockResult);
            mockRequest.query = { page: '1', limit: '20' };

            await AuditController.list(mockRequest as Request, mockResponse as Response, mockNext);

            expect(mockAuditService.list).toHaveBeenCalledWith('store-1', expect.objectContaining({
                page: '1',
                limit: '20'
            }));
            expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
        });
    });

    describe('getCritical', () => {
        it('should get critical logs', async () => {
            const mockLogs = [{ id: 'log-1', riskLevel: 'HIGH' }];
            mockAuditService.getCritical.mockResolvedValue(mockLogs);
            mockRequest.query = { limit: '10' };

            await AuditController.getCritical(mockRequest as Request, mockResponse as Response, mockNext);

            expect(mockAuditService.getCritical).toHaveBeenCalledWith('store-1', 10);
            expect(mockResponse.json).toHaveBeenCalledWith(mockLogs);
        });

        it('should use default limit when not provided', async () => {
            mockAuditService.getCritical.mockResolvedValue([]);
            mockRequest.query = {};

            await AuditController.getCritical(mockRequest as Request, mockResponse as Response, mockNext);

            expect(mockAuditService.getCritical).toHaveBeenCalledWith('store-1', undefined);
        });
    });

    describe('getByUser', () => {
        it('should get logs by user', async () => {
            const mockResult = { items: [], total: 0 };
            mockAuditService.getByUser.mockResolvedValue(mockResult);
            mockRequest.params = { id: 'user-1' };
            mockRequest.query = { page: '1', limit: '20' };

            await AuditController.getByUser(mockRequest as Request, mockResponse as Response, mockNext);

            expect(mockAuditService.getByUser).toHaveBeenCalledWith('store-1', 'user-1', expect.any(Object));
            expect(mockResponse.json).toHaveBeenCalledWith(mockResult);
        });
    });

    describe('getDashboardStats', () => {
        it('should get dashboard stats', async () => {
            const mockStats = { totalLogs: 100, criticalCount: 5 };
            mockAuditService.getDashboardStats.mockResolvedValue(mockStats);

            await AuditController.getDashboardStats(mockRequest as Request, mockResponse as Response, mockNext);

            expect(mockAuditService.getDashboardStats).toHaveBeenCalledWith('store-1');
            expect(mockResponse.json).toHaveBeenCalledWith(mockStats);
        });
    });
});

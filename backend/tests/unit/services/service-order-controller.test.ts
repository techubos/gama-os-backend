/**
 * Unit tests for ServiceOrderController
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Use vi.hoisted to ensure mocks are created before hoisting
const mockServiceOrderService = vi.hoisted(() => ({
    list: vi.fn(),
    create: vi.fn(),
    getById: vi.fn(),
    update: vi.fn(),
    updateStatus: vi.fn(),
    addPayment: vi.fn(),
    calculatePayment: vi.fn(),
    getNextNumber: vi.fn(),
    getByPublicToken: vi.fn(),
    getOperationalMetrics: vi.fn(),
    updateKanbanStatus: vi.fn(),
    calculate: vi.fn(),
    getByPortalToken: vi.fn(),
}));

const mockAuditService = vi.hoisted(() => ({
    log: vi.fn().mockResolvedValue(undefined),
}));

const mockPrisma = vi.hoisted(() => ({
    oSSequence: {
        findUnique: vi.fn(),
    },
    serviceOrder: {
        findFirst: vi.fn(),
    },
}));

vi.mock('../../../src/modules/service-orders/service-order.service.js', () => ({
    ServiceOrderService: mockServiceOrderService,
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: mockAuditService,
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { ServiceOrderController } from '../../../src/modules/service-orders/service-order.controller.js';
import { Request, Response, NextFunction } from 'express';

describe('ServiceOrderController', () => {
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
            user: { sub: 'user-1', storeId: 'store-1' },
        };

        mockResponse = {
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
        };

        mockNext = vi.fn();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('list', () => {
        it('should list service orders', async () => {
            const mockResult = { items: [], total: 0, page: 1 };
            mockServiceOrderService.list.mockResolvedValue(mockResult);
            mockRequest.query = { page: '1', limit: '20' };

            await ServiceOrderController.list(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.list).toHaveBeenCalledWith('store-1', expect.objectContaining({
                page: 1,
                limit: 20,
            }));
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockResult });
        });

        it('should call next on error', async () => {
            const error = new Error('List failed');
            mockServiceOrderService.list.mockRejectedValue(error);

            await ServiceOrderController.list(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('create', () => {
        it('should create service order', async () => {
            const mockOrder = { id: 'os-1', osNumber: 123 };
            mockServiceOrderService.create.mockResolvedValue(mockOrder);
            mockRequest.body = { clientId: 'client-1' };

            await ServiceOrderController.create(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.create).toHaveBeenCalledWith('store-1', 'user-1', mockRequest.body);
            expect(mockAuditService.log).toHaveBeenCalled();
            expect(mockResponse.status).toHaveBeenCalledWith(201);
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockOrder });
        });

        it('should call next on error', async () => {
            const error = new Error('Create failed');
            mockServiceOrderService.create.mockRejectedValue(error);

            await ServiceOrderController.create(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('getById', () => {
        it('should get service order by id', async () => {
            const mockOrder = { id: 'os-1' };
            mockServiceOrderService.getById.mockResolvedValue(mockOrder);
            mockRequest.params = { id: 'os-1' };

            await ServiceOrderController.getById(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.getById).toHaveBeenCalledWith('store-1', 'os-1');
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockOrder });
        });

        it('should call next on error', async () => {
            const error = new Error('GetById failed');
            mockServiceOrderService.getById.mockRejectedValue(error);

            await ServiceOrderController.getById(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('update', () => {
        it('should update service order', async () => {
            const mockOrder = { id: 'os-1', updated: true };
            mockServiceOrderService.update.mockResolvedValue(mockOrder);
            mockRequest.params = { id: 'os-1' };
            mockRequest.body = { laborCost: 10000 };

            await ServiceOrderController.update(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.update).toHaveBeenCalledWith('store-1', 'os-1', 'user-1', mockRequest.body);
            expect(mockAuditService.log).toHaveBeenCalled();
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockOrder });
        });

        it('should call next on error', async () => {
            const error = new Error('Update failed');
            mockServiceOrderService.update.mockRejectedValue(error);

            await ServiceOrderController.update(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('updateStatus', () => {
        it('should update service order status', async () => {
            const mockOrder = { id: 'os-1', status: 'DELIVERED' };
            mockServiceOrderService.updateStatus.mockResolvedValue(mockOrder);
            mockRequest.params = { id: 'os-1' };
            mockRequest.body = { status: 'DELIVERED' };

            await ServiceOrderController.updateStatus(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.updateStatus).toHaveBeenCalledWith('store-1', 'os-1', 'user-1', mockRequest.body);
            expect(mockAuditService.log).toHaveBeenCalled();
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockOrder });
        });

        it('should call next on error', async () => {
            const error = new Error('UpdateStatus failed');
            mockServiceOrderService.updateStatus.mockRejectedValue(error);

            await ServiceOrderController.updateStatus(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('addPayment', () => {
        it('should add payment to service order', async () => {
            const mockResult = {
                payment: { id: 'pay-1', amount: 5000 },
                order: { id: 'os-1' }
            };
            mockServiceOrderService.addPayment.mockResolvedValue(mockResult);
            mockRequest.params = { id: 'os-1' };
            mockRequest.body = { amount: 5000, method: 'CASH' };

            await ServiceOrderController.addPayment(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.addPayment).toHaveBeenCalledWith('store-1', 'os-1', 'user-1', mockRequest.body);
            expect(mockAuditService.log).toHaveBeenCalled();
            expect(mockResponse.status).toHaveBeenCalledWith(201);
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockResult });
        });

        it('should call next on error', async () => {
            const error = new Error('AddPayment failed');
            mockServiceOrderService.addPayment.mockRejectedValue(error);

            await ServiceOrderController.addPayment(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('calculatePayment', () => {
        it('should calculate payment', async () => {
            const mockResult = { laborCost: 10000, partsCost: 5000, total: 15000 };
            mockServiceOrderService.calculatePayment.mockResolvedValue(mockResult);
            mockRequest.body = { laborCost: 10000, partsCost: 5000 };

            await ServiceOrderController.calculatePayment(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.calculatePayment).toHaveBeenCalledWith('store-1', mockRequest.body);
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockResult });
        });

        it('should throw AppError when storeId is missing', async () => {
            mockRequest.storeId = undefined;

            await ServiceOrderController.calculatePayment(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(expect.objectContaining({ message: 'StoreId required' }));
        });
    });

    describe('getNextNumber', () => {
        it('should get next OS number', async () => {
            mockPrisma.oSSequence.findUnique.mockResolvedValue({ lastNumber: 123 });
            mockRequest.params = {};

            await ServiceOrderController.getNextNumber(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockResponse.json).toHaveBeenCalledWith({
                success: true,
                data: { nextNumber: 124 }
            });
        });

        it('should return 1 when no sequence exists', async () => {
            mockPrisma.oSSequence.findUnique.mockResolvedValue(null);

            await ServiceOrderController.getNextNumber(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockResponse.json).toHaveBeenCalledWith({
                success: true,
                data: { nextNumber: 1 }
            });
        });
    });

    describe('getPortal', () => {
        it('should get service order by public token', async () => {
            const mockOrder = { id: 'os-1', publicToken: 'token123' };
            mockServiceOrderService.getByPublicToken.mockResolvedValue(mockOrder);
            mockRequest.params = { token: 'token123' };

            await ServiceOrderController.getPortal(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.getByPublicToken).toHaveBeenCalledWith('token123');
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockOrder });
        });

        it('should call next on error', async () => {
            const error = new Error('GetPortal failed');
            mockServiceOrderService.getByPublicToken.mockRejectedValue(error);

            await ServiceOrderController.getPortal(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('getOperationalMetrics', () => {
        it('should get operational metrics', async () => {
            const mockMetrics = { total: 10, open: 5, closed: 5 };
            mockServiceOrderService.getOperationalMetrics.mockResolvedValue(mockMetrics);

            await ServiceOrderController.getOperationalMetrics(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.getOperationalMetrics).toHaveBeenCalledWith('store-1');
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockMetrics });
        });

        it('should call next on error', async () => {
            const error = new Error('Metrics failed');
            mockServiceOrderService.getOperationalMetrics.mockRejectedValue(error);

            await ServiceOrderController.getOperationalMetrics(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('updateKanbanStatus', () => {
        it('should update kanban status', async () => {
            const mockResult = { id: 'os-1', status: 'IN_PROGRESS' };
            mockServiceOrderService.updateKanbanStatus.mockResolvedValue(mockResult);
            mockRequest.params = { id: 'os-1' };
            mockRequest.body = { status: 'IN_PROGRESS', technicianId: 'tech-1' };

            await ServiceOrderController.updateKanbanStatus(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.updateKanbanStatus).toHaveBeenCalledWith(
                'store-1', 'os-1', 'user-1', 'IN_PROGRESS', 'tech-1'
            );
            expect(mockAuditService.log).toHaveBeenCalled();
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockResult });
        });

        it('should call next on error', async () => {
            const error = new Error('Kanban update failed');
            mockServiceOrderService.updateKanbanStatus.mockRejectedValue(error);

            await ServiceOrderController.updateKanbanStatus(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('generatePortalToken', () => {
        it('should generate portal token', async () => {
            mockPrisma.serviceOrder.findFirst.mockResolvedValue({
                publicToken: 'token123',
                osNumber: 456
            });
            mockRequest.params = { id: 'os-1' };

            await ServiceOrderController.generatePortalToken(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockPrisma.serviceOrder.findFirst).toHaveBeenCalledWith({
                where: { id: 'os-1', storeId: 'store-1' },
                select: { publicToken: true, osNumber: true },
            });
            expect(mockResponse.json).toHaveBeenCalledWith({
                success: true,
                data: { token: 'token123', osNumber: 456 }
            });
        });

        it('should return 404 when order not found', async () => {
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(null);
            mockRequest.params = { id: 'os-1' };

            await ServiceOrderController.generatePortalToken(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockResponse.status).toHaveBeenCalledWith(404);
            expect(mockResponse.json).toHaveBeenCalledWith({
                success: false,
                message: 'OS não encontrada'
            });
        });
    });

    describe('calculate', () => {
        it('should calculate service order', async () => {
            const mockResult = { laborCost: 10000, partsCost: 5000, total: 15000 };
            mockServiceOrderService.calculate.mockResolvedValue(mockResult);
            mockRequest.body = { laborCost: 10000 };

            await ServiceOrderController.calculate(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.calculate).toHaveBeenCalledWith('store-1', 'user-1', mockRequest.body);
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockResult });
        });

        it('should call next on error', async () => {
            const error = new Error('Calculate failed');
            mockServiceOrderService.calculate.mockRejectedValue(error);

            await ServiceOrderController.calculate(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('getByPortalToken', () => {
        it('should get service order by portal token', async () => {
            const mockResult = { id: 'os-1', osNumber: 123 };
            mockServiceOrderService.getByPortalToken.mockResolvedValue(mockResult);
            mockRequest.params = { id: 'os-1' };
            mockRequest.query = { token: 'portal-token' };

            await ServiceOrderController.getByPortalToken(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockServiceOrderService.getByPortalToken).toHaveBeenCalledWith('os-1', 'portal-token');
            expect(mockResponse.json).toHaveBeenCalledWith({ success: true, data: mockResult });
        });

        it('should return 400 when token is missing', async () => {
            mockRequest.params = { id: 'os-1' };
            mockRequest.query = {};

            await ServiceOrderController.getByPortalToken(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockResponse.status).toHaveBeenCalledWith(400);
            expect(mockResponse.json).toHaveBeenCalledWith({
                success: false,
                error: 'Token requerido'
            });
        });

        it('should call next on error', async () => {
            const error = new Error('GetByPortalToken failed');
            mockServiceOrderService.getByPortalToken.mockRejectedValue(error);
            mockRequest.params = { id: 'os-1' };
            mockRequest.query = { token: 'token' };

            await ServiceOrderController.getByPortalToken(
                mockRequest as Request,
                mockResponse as Response,
                mockNext
            );

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });
});

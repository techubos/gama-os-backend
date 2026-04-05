/**
 * Unit tests for asyncHandler middleware
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Request, Response, NextFunction } from 'express';
import { asyncHandler, asyncControllerWrapper } from '../../../src/middleware/async-handler.js';

describe('asyncHandler', () => {
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let mockNext: NextFunction;

    beforeEach(() => {
        mockReq = {};
        mockRes = {};
        mockNext = vi.fn();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should call next with error when handler throws', async () => {
        const error = new Error('Test error');
        const handler = asyncHandler(async () => {
            throw error;
        });

        // The returned function starts an async operation
        const returnedFn = handler(mockReq as Request, mockRes as Response, mockNext);
        // Wait for the promise to settle
        if (returnedFn instanceof Promise) {
            await returnedFn;
        } else {
            // Give async operation time to complete
            await new Promise(resolve => setTimeout(resolve, 10));
        }

        expect(mockNext).toHaveBeenCalledWith(error);
    });

    it('should not call next when handler resolves successfully', async () => {
        const handler = asyncHandler(async () => {
            return 'success';
        });

        const returnedFn = handler(mockReq as Request, mockRes as Response, mockNext);
        if (returnedFn instanceof Promise) {
            await returnedFn;
        } else {
            await new Promise(resolve => setTimeout(resolve, 10));
        }

        expect(mockNext).not.toHaveBeenCalled();
    });

    it('should catch promise rejection', async () => {
        const error = new Error('Async error');
        const handler = asyncHandler(async () => {
            throw error;
        });

        const returnedFn = handler(mockReq as Request, mockRes as Response, mockNext);
        if (returnedFn instanceof Promise) {
            await returnedFn;
        } else {
            await new Promise(resolve => setTimeout(resolve, 10));
        }

        expect(mockNext).toHaveBeenCalled();
    });
});

describe('asyncControllerWrapper', () => {
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let mockNext: NextFunction;

    beforeEach(() => {
        mockReq = {};
        mockRes = {
            status: vi.fn().mockReturnThis(),
            json: vi.fn(),
        };
        mockNext = vi.fn();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should call next with AppError directly', async () => {
        const { AppError } = await import('../../../src/utils/errors.js');
        const appError = new AppError('Test error', 400, 'TEST_ERROR');

        const controller = asyncControllerWrapper(async () => {
            throw appError;
        });

        await controller(mockReq as Request, mockRes as Response, mockNext);

        expect(mockNext).toHaveBeenCalledWith(appError);
    });

    it('should return 500 for non-AppError', async () => {
        const error = new Error('Internal error');
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const controller = asyncControllerWrapper(async () => {
            throw error;
        });

        await controller(mockReq as Request, mockRes as Response, mockNext);

        expect(mockRes.status).toHaveBeenCalledWith(500);
        expect(mockRes.json).toHaveBeenCalledWith({
            success: false,
            error: 'Erro interno do servidor',
        });
        consoleSpy.mockRestore();
    });

    it('should not call next for successful execution', async () => {
        const controller = asyncControllerWrapper(async () => {
            // successful execution - no return needed
        });

        await controller(mockReq as Request, mockRes as Response, mockNext);

        expect(mockNext).not.toHaveBeenCalled();
        expect(mockRes.status).not.toHaveBeenCalled();
    });
});

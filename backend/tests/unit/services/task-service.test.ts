/**
 * Unit tests for TaskService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    taskSequence: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
    },
    task: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        count: vi.fn(),
        aggregate: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
    },
    $transaction: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/utils/ownership.utils.js', () => ({
    OwnershipHelper: {
        validate: vi.fn().mockResolvedValue(undefined),
    },
}));

import { TaskService } from '../../../src/modules/tasks/task.service.js';

describe('TaskService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getNextNumber', () => {
        it('should return next number when sequence exists', async () => {
            mockPrisma.taskSequence.findUnique.mockResolvedValue({ storeId: 'store-1', lastNumber: 5 });
            mockPrisma.taskSequence.update.mockResolvedValue({ storeId: 'store-1', lastNumber: 6 });

            const result = await TaskService.getNextNumber('store-1');

            expect(result).toBe(6);
            expect(mockPrisma.taskSequence.findUnique).toHaveBeenCalledWith({
                where: { storeId: 'store-1' }
            });
            expect(mockPrisma.taskSequence.update).toHaveBeenCalledWith({
                where: { storeId: 'store-1' },
                data: { lastNumber: { increment: 1 } }
            });
        });

        it('should create sequence and return 1 when no sequence exists', async () => {
            mockPrisma.taskSequence.findUnique.mockResolvedValue(null);
            mockPrisma.task.aggregate.mockResolvedValue({ _max: { number: null } });
            mockPrisma.taskSequence.create.mockResolvedValue({ storeId: 'store-1', lastNumber: 1 });

            const result = await TaskService.getNextNumber('store-1');

            expect(result).toBe(1);
            expect(mockPrisma.taskSequence.create).toHaveBeenCalledWith({
                data: { storeId: 'store-1', lastNumber: 1 }
            });
        });

        it('should use max number + 1 when no sequence exists but tasks exist', async () => {
            mockPrisma.taskSequence.findUnique.mockResolvedValue(null);
            mockPrisma.task.aggregate.mockResolvedValue({ _max: { number: 10 } });
            mockPrisma.taskSequence.create.mockResolvedValue({ storeId: 'store-1', lastNumber: 11 });

            const result = await TaskService.getNextNumber('store-1');

            expect(result).toBe(11);
        });
    });

    describe('list', () => {
        it('should list tasks with pagination', async () => {
            const mockTasks = [
                { id: 'task-1', title: 'Task 1', status: 'PENDING' },
                { id: 'task-2', title: 'Task 2', status: 'PENDING' },
            ];
            mockPrisma.task.findMany.mockResolvedValue(mockTasks);
            mockPrisma.task.count.mockResolvedValue(2);

            const result = await TaskService.list('store-1', { page: 1, limit: 20 });

            expect(result.tasks).toEqual(mockTasks);
            expect(result.pagination).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
        });

        it('should apply status filter', async () => {
            mockPrisma.task.findMany.mockResolvedValue([]);
            mockPrisma.task.count.mockResolvedValue(0);

            await TaskService.list('store-1', { status: 'COMPLETED' });

            expect(mockPrisma.task.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ status: 'COMPLETED' })
                })
            );
        });

        it('should apply priority filter', async () => {
            mockPrisma.task.findMany.mockResolvedValue([]);
            mockPrisma.task.count.mockResolvedValue(0);

            await TaskService.list('store-1', { priority: 'HIGH' });

            expect(mockPrisma.task.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ priority: 'HIGH' })
                })
            );
        });

        it('should apply assigneeId filter', async () => {
            mockPrisma.task.findMany.mockResolvedValue([]);
            mockPrisma.task.count.mockResolvedValue(0);

            await TaskService.list('store-1', { assigneeId: 'user-1' });

            expect(mockPrisma.task.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ assigneeId: 'user-1' })
                })
            );
        });

        it('should apply dueDate filter with start and end of day', async () => {
            mockPrisma.task.findMany.mockResolvedValue([]);
            mockPrisma.task.count.mockResolvedValue(0);

            await TaskService.list('store-1', { dueDate: '2024-03-15' });

            expect(mockPrisma.task.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        dueDate: {
                            gte: new Date('2024-03-15T00:00:00.000Z'),
                            lte: new Date('2024-03-15T23:59:59.999Z')
                        }
                    })
                })
            );
        });

        it('should calculate correct offset from page and limit', async () => {
            mockPrisma.task.findMany.mockResolvedValue([]);
            mockPrisma.task.count.mockResolvedValue(0);

            await TaskService.list('store-1', { page: 3, limit: 10 });

            expect(mockPrisma.task.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    skip: 20,
                    take: 10
                })
            );
        });

        it('should use default pagination values', async () => {
            mockPrisma.task.findMany.mockResolvedValue([]);
            mockPrisma.task.count.mockResolvedValue(0);

            await TaskService.list('store-1', {});

            expect(mockPrisma.task.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    skip: 0,
                    take: 20
                })
            );
        });
    });

    describe('updateStatus', () => {
        it('should update task status', async () => {
            const mockTask = { id: 'task-1', status: 'PENDING' };
            const updatedTask = { id: 'task-1', status: 'COMPLETED', completedAt: new Date() };
            mockPrisma.task.findFirst.mockResolvedValue(mockTask);
            mockPrisma.task.update.mockResolvedValue(updatedTask);

            const result = await TaskService.updateStatus('store-1', 'task-1', 'COMPLETED' as any);

            expect(result.status).toBe('COMPLETED');
            expect(mockPrisma.task.update).toHaveBeenCalledWith({
                where: { id: 'task-1' },
                data: {
                    status: 'COMPLETED',
                    completedAt: expect.any(Date)
                },
                include: { assignee: { select: { id: true, name: true, photo: true } } }
            });
        });

        it('should throw error when task not found', async () => {
            mockPrisma.task.findFirst.mockResolvedValue(null);

            await expect(TaskService.updateStatus('store-1', 'nonexistent', 'COMPLETED' as any))
                .rejects.toThrow('Tarefa não encontrada');
        });

        it('should set completedAt when status is COMPLETED', async () => {
            const mockTask = { id: 'task-1', status: 'PENDING' };
            mockPrisma.task.findFirst.mockResolvedValue(mockTask);
            mockPrisma.task.update.mockResolvedValue({ id: 'task-1', status: 'COMPLETED', completedAt: new Date() });

            await TaskService.updateStatus('store-1', 'task-1', 'COMPLETED' as any);

            expect(mockPrisma.task.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ completedAt: expect.any(Date) })
                })
            );
        });
    });

    describe('delete', () => {
        it('should delete task', async () => {
            const mockTask = { id: 'task-1', title: 'Task to delete' };
            mockPrisma.task.findFirst.mockResolvedValue(mockTask);
            mockPrisma.task.delete.mockResolvedValue(mockTask);

            const result = await TaskService.delete('store-1', 'task-1');

            expect(mockPrisma.task.delete).toHaveBeenCalledWith({ where: { id: 'task-1' } });
        });

        it('should throw error when task not found', async () => {
            mockPrisma.task.findFirst.mockResolvedValue(null);

            await expect(TaskService.delete('store-1', 'nonexistent'))
                .rejects.toThrow('Tarefa não encontrada');
        });
    });

    describe('getToday', () => {
        it('should return today tasks for user', async () => {
            const mockTasks = [
                { id: 'task-1', title: 'Task 1', status: 'PENDING' },
            ];
            mockPrisma.task.findMany.mockResolvedValue(mockTasks);
            mockPrisma.task.count.mockResolvedValue(1);

            const result = await TaskService.getToday('store-1', 'user-1');

            expect(result.tasks).toHaveLength(1);
            expect(mockPrisma.task.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        assigneeId: 'user-1',
                        status: 'PENDING'
                    })
                })
            );
        });

        it('should call list with correct dueDate filter', async () => {
            mockPrisma.task.findMany.mockResolvedValue([]);
            mockPrisma.task.count.mockResolvedValue(0);

            await TaskService.getToday('store-1', 'user-1');

            const today = new Date().toISOString().split('T')[0];
            expect(mockPrisma.task.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        dueDate: {
                            gte: expect.any(Date),
                            lte: expect.any(Date)
                        }
                    })
                })
            );
        });
    });

    describe('create', () => {
        it('should create a task', async () => {
            const mockTask = {
                id: 'task-1',
                number: 1,
                title: 'New Task',
                status: 'PENDING',
                assignee: { id: 'user-1', name: 'John' }
            };

            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.taskSequence.findUnique.mockResolvedValue({ storeId: 'store-1', lastNumber: 5 });
            mockPrisma.taskSequence.update.mockResolvedValue({ storeId: 'store-1', lastNumber: 6 });
            mockPrisma.task.create.mockResolvedValue(mockTask);

            const result = await TaskService.create('store-1', 'user-1', {
                title: 'New Task',
                type: 'GENERAL',
                priority: 'MEDIUM'
            });

            expect(result.title).toBe('New Task');
            expect(mockPrisma.task.create).toHaveBeenCalled();
        });

        it('should create task when no sequence exists', async () => {
            const mockTask = {
                id: 'task-1',
                number: 1,
                title: 'New Task',
                status: 'PENDING'
            };

            mockPrisma.$transaction.mockImplementation(async (callback) => {
                return callback(mockPrisma);
            });
            mockPrisma.taskSequence.findUnique.mockResolvedValue(null);
            mockPrisma.task.aggregate.mockResolvedValue({ _max: { number: null } });
            mockPrisma.taskSequence.create.mockResolvedValue({ storeId: 'store-1', lastNumber: 1 });
            mockPrisma.task.create.mockResolvedValue(mockTask);

            const result = await TaskService.create('store-1', 'user-1', {
                title: 'New Task',
                type: 'GENERAL',
                priority: 'MEDIUM'
            });

            expect(result.number).toBe(1);
            expect(mockPrisma.taskSequence.create).toHaveBeenCalled();
        });
    });
});

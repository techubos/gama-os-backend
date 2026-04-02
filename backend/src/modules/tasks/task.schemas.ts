import { z } from 'zod';
import { TaskType, TaskPriority, TaskStatus } from '@prisma/client';

export const recurringRuleSchema = z.object({
    frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']),
    interval: z.number().int().min(1).optional().default(1),
    endDate: z.string().datetime().optional().nullable(),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
});

export const createTaskSchema = z.object({
    body: z.object({
        type: z.nativeEnum(TaskType),
        title: z.string().min(1, 'O título é obrigatório'),
        description: z.string().optional().nullable(),
        assigneeId: z.string().min(1, 'Responsável é obrigatório'),
        priority: z.nativeEnum(TaskPriority).optional().default('NORMAL'),
        dueDate: z.string().datetime().optional().nullable(),
        serviceOrderId: z.string().optional().nullable(),
        clientId: z.string().optional().nullable(),
        isRecurring: z.boolean().optional().default(false),
        recurringRule: recurringRuleSchema.optional().nullable(),
        attachments: z.array(z.string()).optional().default([]),
    }),
});

export const updateTaskStatusSchema = z.object({
    params: z.object({
        id: z.string().min(1),
    }),
    body: z.object({
        status: z.nativeEnum(TaskStatus),
    }),
});

export const listTasksSchema = z.object({
    query: z.object({
        status: z.preprocess((val) => (val === '' ? undefined : val), z.nativeEnum(TaskStatus).optional()),
        priority: z.preprocess((val) => (val === '' ? undefined : val), z.nativeEnum(TaskPriority).optional()),
        type: z.preprocess((val) => (val === '' ? undefined : val), z.nativeEnum(TaskType).optional()),
        assigneeId: z.string().optional(),
        dueDate: z.string().optional(), // Expected format YYYY-MM-DD
        page: z.string().regex(/^\d+$/).transform(Number).optional().default('1'),
        limit: z.string().regex(/^\d+$/).transform(Number).optional().default('20'),
    }),
});

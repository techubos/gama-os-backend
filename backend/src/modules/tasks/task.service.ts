import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/errors.js';
import { TaskStatus } from '@prisma/client';
import { Prisma } from '@prisma/client';
export class TaskService {
    static async getNextNumber(storeId: string): Promise<number> {
        return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // Use FOR UPDATE to lock the row and prevent race conditions
            const result = await tx.$queryRaw<{ lastNumber: bigint }[]>`
                SELECT "lastNumber" FROM "taskSequence"
                WHERE "storeId" = ${storeId}
                FOR UPDATE
            `;

            if (result.length === 0) {
                // No sequence exists, create with next available number
                const maxOrder = await tx.task.aggregate({
                    where: { storeId },
                    _max: { number: true }
                });
                const startNumber = (maxOrder._max.number || 0) + 1;
                await tx.$executeRaw`
                    INSERT INTO "taskSequence" ("storeId", "lastNumber")
                    VALUES (${storeId}, ${startNumber})
                `;
                return startNumber;
            }

            // Atomic increment with FOR UPDATE lock
            const updated = await tx.$executeRaw`
                UPDATE "taskSequence"
                SET "lastNumber" = "lastNumber" + 1
                WHERE "storeId" = ${storeId}
            `;

            return Number(result[0].lastNumber) + 1;
        });
    }

    static async list(storeId: string, filters: any = {}) {
        const page = Number(filters.page) || 1;
        const limit = Math.min(Number(filters.limit) || 20, 100); // SECURITY: cap at 100 to prevent DoS
        const offset = (page - 1) * limit;

        const where: any = { storeId };

        if (filters.status) where.status = filters.status;
        if (filters.priority) where.priority = filters.priority;
        if (filters.type) where.type = filters.type;
        if (filters.assigneeId) where.assigneeId = filters.assigneeId;

        if (filters.dueDate) {
            const dateStr = filters.dueDate as string;
            const startOfDay = new Date(`${dateStr}T00:00:00.000Z`);
            const endOfDay = new Date(`${dateStr}T23:59:59.999Z`);

            where.dueDate = {
                gte: startOfDay,
                lte: endOfDay
            };
        }

        const [tasks, total] = await Promise.all([
            prisma.task.findMany({
                where: { ...where, storeId },
                skip: offset,
                take: limit,
                orderBy: [
                    { priority: 'desc' }, // CRITICAL first
                    { dueDate: 'asc' },   // Then by due date
                    { createdAt: 'desc' } // Then fallback newest
                ],
                include: {
                    assignee: { select: { id: true, name: true, photo: true } },
                    client: { select: { id: true, name: true } },
                    serviceOrder: { select: { osNumber: true } }
                }
            }),
            prisma.task.count({ where })
        ]);

        return {
            tasks,
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        };
    }

    static async getToday(storeId: string, userId: string) {
        const now = new Date();
        const localDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const todayStr = localDate.toISOString().split('T')[0];

        return this.list(storeId, {
            assigneeId: userId,
            dueDate: todayStr,
            status: 'PENDING',
            page: 1,
            limit: 50
        });
    }

    static async create(storeId: string, createdBy: string, data: any) {
        // --- BLINDAGEM DE INTEGRIDADE RELACIONAL (FORENSIC HARDENING) ---
        const { OwnershipHelper } = await import('../../utils/ownership.utils.js');
        await Promise.all([
            OwnershipHelper.validate('user', [createdBy, data.assigneeId], storeId),
            OwnershipHelper.validate('client', data.clientId, storeId),
            OwnershipHelper.validate('serviceOrder', data.serviceOrderId, storeId),
        ]);

        return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // Use FOR UPDATE to lock the row and prevent race conditions
            const existingSeq = await tx.$queryRaw<{ lastNumber: bigint }[]>`
                SELECT "lastNumber" FROM "taskSequence"
                WHERE "storeId" = ${storeId}
                FOR UPDATE
            `;

            let taskNumber: number;

            if (existingSeq.length === 0) {
                const maxOrder = await tx.task.aggregate({
                    where: { storeId },
                    _max: { number: true }
                });
                const startNumber = (maxOrder._max.number || 0) + 1;
                await tx.$executeRaw`
                    INSERT INTO "taskSequence" ("storeId", "lastNumber")
                    VALUES (${storeId}, ${startNumber})
                `;
                taskNumber = startNumber;
            } else {
                // Atomic increment with FOR UPDATE lock
                await tx.$executeRaw`
                    UPDATE "taskSequence"
                    SET "lastNumber" = "lastNumber" + 1
                    WHERE "storeId" = ${storeId}
                `;
                taskNumber = Number(existingSeq[0].lastNumber) + 1;
            }

            return tx.task.create({
                data: {
                    storeId,
                    number: taskNumber,
                    createdBy,
                    type: data.type,
                    title: data.title,
                    description: data.description,
                    assigneeId: data.assigneeId,
                    priority: data.priority,
                    dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
                    serviceOrderId: data.serviceOrderId,
                    clientId: data.clientId,
                    isRecurring: data.isRecurring,
                    recurringRule: data.recurringRule,
                    attachments: data.attachments || [],
                    status: 'PENDING'
                },
                include: {
                    assignee: { select: { id: true, name: true, photo: true } },
                }
            });
        });
    }

    static async updateStatus(storeId: string, id: string, status: TaskStatus) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Move read inside transaction to prevent TOCTOU race
            const task = await tx.task.findFirst({ where: { id, storeId } });
            if (!task) throw new AppError('Tarefa não encontrada', 404);

            return tx.task.update({
                where: { id, storeId }, // SECURITY: added storeId to WHERE
                data: {
                    status,
                    completedAt: status === 'COMPLETED' ? new Date() : null
                },
                include: {
                    assignee: { select: { id: true, name: true, photo: true } },
                }
            });
        });
    }

    static async delete(storeId: string, id: string) {
        return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Move read inside transaction to prevent TOCTOU race
            const task = await tx.task.findFirst({ where: { id, storeId } });
            if (!task) throw new AppError('Tarefa não encontrada', 404);

            return tx.task.delete({
                where: { id, storeId } // SECURITY: added storeId to WHERE
            });
        });
    }
}

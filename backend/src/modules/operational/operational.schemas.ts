import { z } from 'zod';

export const updateKanbanSchema = z.object({
    status: z.string().min(1, 'Status é obrigatório'),
    technicianId: z.string().optional().nullable(),
});

import { z } from 'zod';

export const saveStepSchema = z.object({
    data: z.record(z.unknown()).refine(
        (val) => {
            const size = Buffer.byteLength(JSON.stringify(val), 'utf8');
            return size <= 100 * 1024; // 100KB max
        },
        { message: 'Dados de onboarding excedem 100KB' }
    ).optional().default({}),
});

export const skipStepSchema = z.object({
    currentStep: z.number().int().min(1).max(6),
});

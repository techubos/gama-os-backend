import { Prisma } from '@prisma/client';
import { DEFAULT_TAKE_LIMIT } from '../constants.js';

/**
 * Extensão Prisma para garantir limites (take) em todas as queries findMany
 */
export const prismaLimitExtension = Prisma.defineExtension({
    query: {
        $allModels: {
            async findMany({ args, query }) {
                if (args.take === undefined && args.cursor === undefined) {
                    args.take = DEFAULT_TAKE_LIMIT;
                }
                return query(args);
            },
        },
    },
});

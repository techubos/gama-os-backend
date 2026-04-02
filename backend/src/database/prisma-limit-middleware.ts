import { Prisma } from '@prisma/client';

/**
 * Extensão Prisma para garantir limites (take) em todas as queries findMany
 */
export const prismaLimitExtension = Prisma.defineExtension({
    query: {
        $allModels: {
            async findMany({ args, query }) {
                if (args.take === undefined && args.cursor === undefined) {
                    args.take = 50;
                }
                return query(args);
            },
        },
    },
});

export const limitGuard = {
    query: {
        $allModels: {
            async findMany({ args, query }: any) {
                if (args.take === undefined && args.cursor === undefined) {
                    args.take = 50;
                }
                return query(args);
            },
        },
    },
};

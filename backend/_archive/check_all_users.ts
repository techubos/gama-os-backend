import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
    console.log('Fetching all users');
    const users = await prisma.user.findMany({
        include: { store: true }
    });
    console.log(users.map(u => ({ email: u.email, id: u.id, store: u.store?.slug })));
}

main().finally(() => prisma.$disconnect());

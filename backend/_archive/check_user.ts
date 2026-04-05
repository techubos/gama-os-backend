import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
    console.log('Fetching user gamadigital20@gmail.com');
    const u = await prisma.user.findFirst({
        where: { email: 'gamadigital20@gmail.com' },
        include: { store: true }
    });
    console.log(u);
}

main().finally(() => prisma.$disconnect());

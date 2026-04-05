const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
    try {
        const user = await prisma.user.findFirst({
            select: { email: true }
        });
        console.log('VALID_USER_EMAIL:', user ? user.email : 'null');
    } catch (err) {
        console.error('Error fetching user:', err.message);
    } finally {
        await prisma.$disconnect();
    }
}

main();

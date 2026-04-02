import { prisma } from './config/database.js';

async function main() {
    const user = await prisma.user.findFirst({
        select: { email: true }
    });
    console.log('VALID_USER_EMAIL:', user?.email);
    process.exit(0);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});

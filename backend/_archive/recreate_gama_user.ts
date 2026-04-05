import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
    console.log('Recreating gamadigital20@gmail.com');

    let store = await prisma.store.findUnique({ where: { slug: 'gama-store' } });
    if (!store) {
        store = await prisma.store.create({
            data: {
                name: 'GAMA Store',
                slug: 'gama-store',
                plan: 'PROFESSIONAL',
            }
        });
    }

    const passwordHash = await bcrypt.hash('admin123', 10);

    const user = await prisma.user.upsert({
        where: {
            email_storeId: {
                email: 'gamadigital20@gmail.com',
                storeId: store.id
            }
        },
        update: {
            passwordHash,
            role: 'SUPER_ADMIN',
        },
        create: {
            storeId: store.id,
            name: 'Gama Digital',
            email: 'gamadigital20@gmail.com',
            passwordHash,
            role: 'SUPER_ADMIN',
            permissions: JSON.stringify(['*']),
        },
    });

    console.log(`User created: ${user.email} (Password: admin123)`);
}

main().finally(() => prisma.$disconnect());

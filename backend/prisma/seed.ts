import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
    console.log('Seeding default store and user...');

    // Create default store
    const store = await prisma.store.upsert({
        where: { slug: 'gama-store' },
        update: {},
        create: {
            name: 'GAMA Store',
            slug: 'gama-store',
            plan: 'PROFESSIONAL',
        },
    });

    // Hash password
    const passwordHash = await bcrypt.hash('admin123', 10);

    // Create default user
    const admin = await prisma.user.upsert({
        where: {
            email_storeId: {
                email: 'admin@admin.com',
                storeId: store.id
            }
        },
        update: {
            passwordHash,
            role: 'SUPER_ADMIN',
        },
        create: {
            storeId: store.id,
            name: 'Admin',
            email: 'admin@admin.com',
            passwordHash,
            role: 'SUPER_ADMIN',
            permissions: JSON.stringify(['*']),
        },
    });

    console.log(`Seed completed. Admin email: ${admin.email}, password: admin123`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });

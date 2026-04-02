import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Creating new store and user...');

  const store = await prisma.store.create({
    data: {
      name: 'Gama Digital',
      slug: 'gama-digital-' + Date.now(), // Para evitar conflitos de slug
      plan: 'PROFESSIONAL',
    },
  });

  const passwordHash = await bcrypt.hash('124578', 10);

  const admin = await prisma.user.create({
    data: {
      storeId: store.id,
      name: 'Gama Digital',
      email: 'gamadigital020@gmail.com',
      passwordHash,
      role: 'SUPER_ADMIN',
      permissions: JSON.stringify(['*']),
    },
  });

  console.log(`Created! Email: ${admin.email}, password: 124578`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

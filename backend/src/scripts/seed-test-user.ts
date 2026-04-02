import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('password123', 10);
  
  const store = await prisma.store.upsert({
    where: { slug: 'test-store' },
    update: {},
    create: {
      name: 'Test Store',
      slug: 'test-store',
    },
  });

  const user = await prisma.user.upsert({
    where: { email_storeId: { email: 'test@example.com', storeId: store.id } },
    update: {},
    create: {
      storeId: store.id,
      name: 'Test User',
      email: 'test@example.com',
      passwordHash,
      role: 'OWNER',
      permissions: JSON.parse('["*"]'),
    },
  });

  console.log('Seed successful:', { storeId: store.id, userId: user.id });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

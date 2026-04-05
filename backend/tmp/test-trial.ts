// Quick test to verify trial confirm flow
import { prisma } from './src/config/database.js';

async function test() {
  const lead = await prisma.trialLead.findFirst({
    where: { email: 'auditoria@test.com' },
    orderBy: { createdAt: 'desc' },
    include: { store: true }
  });

  console.log('Trial Lead:', {
    id: lead?.id,
    status: lead?.trialStatus,
    token: lead?.confirmationToken ? 'HAS_TOKEN' : 'NO_TOKEN',
    expires: lead?.tokenExpiresAt,
    storeName: lead?.store?.name,
    storeSlug: lead?.store?.slug
  });

  // Test if expired
  if (lead?.tokenExpiresAt) {
    const isExpired = new Date() > new Date(lead.tokenExpiresAt);
    console.log('Token expired:', isExpired);
  }

  await prisma.$disconnect();
}

test().catch(console.error);
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function audit() {
  console.log('--- Auditoria de Dados Legados ---');

  // 1. GoalTypes Mortos
  const deadGoalTypes = ['DEVICE_SALES', 'CONVERSION', 'WARRANTY_REDUCTION'];
  const goalsWithDeadTypes = await prisma.goal.count({
    where: { type: { in: deadGoalTypes as any } }
  });
  console.log(`Metas com tipos mortos (DEVICE_SALES, CONVERSION, WARRANTY_REDUCTION): ${goalsWithDeadTypes}`);

  // 2. Flags Obsoletas no User
  const usersWithCancelSales = await prisma.user.count({
    where: { canCancelSales: true }
  });
  const usersWithEditPrices = await prisma.user.count({
    where: { canEditPrices: true }
  });
  console.log(`Usuários com canCancelSales=true: ${usersWithCancelSales}`);
  console.log(`Usuários com canEditPrices=true: ${usersWithEditPrices}`);

  // 3. Campos de Comissão no User
  const usersWithCommissionType = await prisma.user.count({
    where: { commissionType: { not: null } }
  });
  console.log(`Usuários com commissionType preenchido: ${usersWithCommissionType}`);

  await prisma.$disconnect();
}

audit();

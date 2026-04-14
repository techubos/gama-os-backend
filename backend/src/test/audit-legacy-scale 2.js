import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function runDetailedAudit() {
    console.log('🔍 Iniciando Auditoria Detalhada de Legado...');
    
    try {
        const totalUsers = await prisma.user.count({ where: { isActive: true } });
        const totalFixedRules = await prisma.commissionRule.count({ where: { type: 'FIXED' } });
        const totalPctRules = await prisma.commissionRule.count({ where: { type: 'PERCENTAGE' } });

        // Salários abaixo do salário mínimo (R$ 1.412,00 -> 141200 cents)
        const suspiciousSalaries = await prisma.user.findMany({
            where: {
                isActive: true,
                baseSalary: { gt: 0, lt: 140000 }
            },
            select: { id: true, name: true, baseSalary: true, role: true }
        });

        // Comissões fixas abaixo de R$ 5,00 (500 cents)
        const suspiciousRules = await prisma.commissionRule.findMany({
            where: {
                type: 'FIXED',
                value: { gt: 0, lt: 500 }
            },
            include: { user: { select: { name: true } } }
        });

        console.log('\n=== PANORAMA GERAL ===');
        console.log(`Total de Usuários Ativos: ${totalUsers}`);
        console.log(`Total de Regras FIXAS: ${totalFixedRules}`);
        console.log(`Total de Regras PERCENTUAIS: ${totalPctRules}`);

        console.log('\n=== DETECÇÃO DE RISCO ===');
        console.log(`Salários < R$ 1.400,00: ${suspiciousSalaries.length}`);
        suspiciousSalaries.forEach(s => {
            console.log(`  - [${s.role}] ${s.name}: ${s.baseSalary} cents (R$ ${(s.baseSalary/100).toFixed(2)})`);
        });

        console.log(`\nRegras Fixas < R$ 5,00: ${suspiciousRules.length}`);
        suspiciousRules.forEach(r => {
            console.log(`  - [${r.module}] ${r.user?.name || 'Global'}: ${r.value} (R$ ${(Number(r.value)/100).toFixed(2)})`);
        });

        if (suspiciousSalaries.length === 0 && suspiciousRules.length === 0) {
            console.log('\n✅ Nenhum registro suspeito detectado.');
        } else {
            console.log('\n⚠️ Alerta: Registros detectados com valores baixos. Podem ser legítimos ou erro de escala 100x.');
        }

    } catch (error) {
        console.error('❌ Erro:', error);
    } finally {
        await prisma.$disconnect();
    }
}

runDetailedAudit();

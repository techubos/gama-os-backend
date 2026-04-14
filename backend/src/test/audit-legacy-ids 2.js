import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function runDetailedIdAudit() {
    console.log('🔍 Iniciando Auditoria Granular por IDs (Escala 100x)...');
    
    try {
        // 1. Auditoria de User.baseSalary
        const suspiciousSalaries = await prisma.user.findMany({
            where: {
                isActive: true,
                baseSalary: { gt: 0, lt: 100000 } // Limite sensível: < R$ 1.000,00
            },
            select: {
                id: true,
                storeId: true,
                name: true,
                baseSalary: true,
                role: true
            }
        });

        // 2. Auditoria de CommissionRule FIXED
        const suspiciousRules = await prisma.commissionRule.findMany({
            where: {
                type: 'FIXED',
                value: { gt: 0, lt: 1000 } // Limite sensível: < R$ 10,00
            },
            include: {
                user: { select: { name: true } }
            }
        });

        const report = {
            salaries: suspiciousSalaries.map(s => ({
                id: s.id,
                storeId: s.storeId,
                name: s.name,
                currentValueCents: s.baseSalary,
                interpretedReais: (s.baseSalary || 0) / 100,
                suggestedValueCents: (s.baseSalary || 0) * 100,
                motive: 'Salário ativo inferior a R$ 1.000,00 (indício de escala 100x menor).'
            })),
            rules: suspiciousRules.map(r => ({
                id: r.id,
                storeId: r.storeId,
                reference: r.user?.name || 'Global / ' + r.module,
                currentValueCents: Number(r.value),
                interpretedReais: Number(r.value) / 100,
                suggestedValueCents: Number(r.value) * 100,
                motive: 'Comissão fixa inferior a R$ 10,00 (indício de que R$ 10,00+ virou centavos).'
            }))
        };

        console.log('\n=== RELATÓRIO DETALHADO PARA REVISÃO ===');
        console.log('\n--- [User.baseSalary] ---');
        if (report.salaries.length === 0) console.log('Nenhum registro suspeito.');
        report.salaries.forEach(s => {
            console.log(JSON.stringify(s, null, 2));
        });

        console.log('\n--- [CommissionRule FIXED] ---');
        if (report.rules.length === 0) console.log('Nenhum registro suspeito.');
        report.rules.forEach(r => {
            console.log(JSON.stringify(r, null, 2));
        });

        console.log('\nTotal Suspeitos:', report.salaries.length + report.rules.length);

    } catch (error) {
        console.error('❌ Erro na auditoria:', error);
    } finally {
        await prisma.$disconnect();
    }
}

runDetailedIdAudit();

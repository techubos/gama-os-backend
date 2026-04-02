import { prisma } from '../config/database.js';

async function detectLegacyScaleIssues() {
    console.log('🔍 Iniciando Detecção de Legado Corrompido (Escala 100x)...');
    
    const report = {
        suspiciousSalaries: [] as any[],
        suspiciousFixedRules: [] as any[],
        totalAnalyzed: 0
    };

    try {
        // 1. Detectar salários suspeitamente baixos
        // Um salário de R$ 1.500,00 deveria ser 150000 cents.
        // Se for < 5000 (R$ 50,00), é quase certamente erro de escala.
        const lowSalaries = await prisma.user.findMany({
            where: {
                baseSalary: { gt: 0, lt: 5000 },
                isActive: true
            },
            select: { id: true, name: true, baseSalary: true, email: true }
        });
        report.suspiciousSalaries = lowSalaries;

        // 2. Detectar comissões fixas suspeitamente baixas
        // Se uma regra FIXED for < 100 (R$ 1,00), é muito provável que seja erro de escala (ex: inseriram 50.00 e virou 50 cents).
        // Nota: Regras de R$ 1,00 a R$ 5,00 podem existir, mas são candidatas a revisão.
        const lowFixedRules = await prisma.commissionRule.findMany({
            where: {
                type: 'FIXED',
                value: { gt: 0, lt: 100 }
            },
            include: { user: { select: { name: true } } }
        });
        report.suspiciousFixedRules = lowFixedRules;

        console.log('\n--- RELATÓRIO DE IMPACTO ---');
        console.log(`Salários Suspeitos (< R$ 50): ${lowSalaries.length}`);
        lowSalaries.forEach((s: any) => console.log(`  - ${s.name}: ${s.baseSalary} cents (Provável R$ ${s.baseSalary?.toFixed(2)})`));

        console.log(`Regras Fixas Suspeitas (< R$ 1): ${lowFixedRules.length}`);
        lowFixedRules.forEach((r: any) => console.log(`  - ${r.user?.name || 'Global'} (${r.module}): ${r.value} cents`));

        if (lowSalaries.length === 0 && lowFixedRules.length === 0) {
            console.log('✅ Nenhum dado flagrantemente corrompido encontrado (critério rigoroso).');
        } else {
            console.log('⚠️ Recomenda-se revisão manual dos registros acima antes da migração de correção.');
        }

    } catch (error) {
        console.error('❌ Erro na detecção:', error);
    } finally {
        await prisma.$disconnect();
    }
}

detectLegacyScaleIssues();

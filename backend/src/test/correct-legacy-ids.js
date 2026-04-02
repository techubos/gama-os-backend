import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * CONFIGURAÇÃO DE IDs APROVADOS PARA CORREÇÃO
 * Cole os IDs identificados no relatório de auditoria aqui.
 */
const APPROVED_FOR_CORRECTION = {
    userIds: [] as string[], // Ex: ['clx123...', 'clx456...']
    ruleIds: [] as string[]  // Ex: ['clx789...', 'clx012...']
};

async function runManualCorrection() {
    if (APPROVED_FOR_CORRECTION.userIds.length === 0 && APPROVED_FOR_CORRECTION.ruleIds.length === 0) {
        console.log('ℹ️ Nenhum ID configurado para correção. Abortando.');
        return;
    }

    console.log('🛠️ Iniciando Correção Manual por IDs...');
    console.log(`- Usuários: ${APPROVED_FOR_CORRECTION.userIds.length}`);
    console.log(`- Regras: ${APPROVED_FOR_CORRECTION.ruleIds.length}`);

    try {
        await prisma.$transaction(async (tx) => {
            // 1. Corrigir Salários dos Usuários Aprovados
            if (APPROVED_FOR_CORRECTION.userIds.length > 0) {
                const updatedUsers = await tx.user.updateMany({
                    where: { id: { in: APPROVED_FOR_CORRECTION.userIds } },
                    data: { baseSalary: { multiply: 100 } }
                });
                console.log(`✅ Salários atualizados: ${updatedUsers.count}`);
            }

            // 2. Corrigir Regras Fixas Aprovadas
            if (APPROVED_FOR_CORRECTION.ruleIds.length > 0) {
                // Infelizmente Prisma updateMany não suporta multiply em Decimal fields facilmente em todas as versões
                // Vamos usar loop controlado para garantir precisão Decimal
                for (const id of APPROVED_FOR_CORRECTION.ruleIds) {
                    const rule = await tx.commissionRule.findUnique({ where: { id } });
                    if (rule && rule.type === 'FIXED') {
                        await tx.commissionRule.update({
                            where: { id },
                            data: { value: Number(rule.value) * 100 }
                        });
                        console.log(`  - Regra [${id}] corrigida para: ${Number(rule.value) * 100}`);
                    }
                }
                console.log(`✅ Regras fixas atualizadas.`);
            }
        });

        console.log('\n✨ Correção finalizada com sucesso.');

    } catch (error) {
        console.error('❌ Erro durante a correção:', error);
    } finally {
        await prisma.$disconnect();
    }
}

runManualCorrection();

import { Prisma } from '@prisma/client';

export class GoalRewardEngine {
    /**
     * Motor responsável por avaliar as metas que bateram 100% no mês fechado
     * e distribuir o Bônus de Fechamento de forma idempotente.
     * 
     * @param tx Transação ativa do fechamento
     * @param storeId ID da loja
     * @param month Mês do fechamento (1 a 12)
     * @param year Ano do fechamento
     * @param snapshotPayload Payload congelado do fechamento já executado
     */
    static async evaluateAndPayGoals(
        tx: Prisma.TransactionClient,
        storeId: string,
        month: number,
        year: number,
        snapshotPayload: any
    ) {
        const periodStr = `${year}-${month.toString().padStart(2, '0')}`;
        // Para elegibilidade temporal, limitamos o fim do mês (UTC)
        // month é 1-12, day=0 significa último dia do mês anterior em JS Date
        // Date.UTC(year, month, 0, ...) com month 1-12 = último dia desse mês
        const endOfMonth = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

        // 1. Extrair TODAS as metas batidas (>= 100%) diretamente do SNAPSHOT (fonte da verdade)
        const goalsSummary = snapshotPayload.goalsSummary || {};
        
        const goalsArray = Array.isArray(goalsSummary) ? goalsSummary : [];
        const allBathedGoalsFromSnapshot = goalsArray.filter((g: any) => (g.achieved / g.target) >= 1);

        if (allBathedGoalsFromSnapshot.length === 0) {
            return; // Nenhuma meta batida no snapshot, nada a pagar.
        }

        // 2. Buscar as regras de recompensa (rewardAmount) dessas metas no banco de dados.
        // O snapshot pode não ter o rewardAmount salvo (dependendo da versão), então puxamos da base no momento.
        const goalIds = allBathedGoalsFromSnapshot.map((g: any) => g.id);
        
        const dbGoals = await tx.goal.findMany({
            where: {
                storeId,
                id: { in: goalIds }
            }
        });

        // 3. Processar o pagamento para cada meta válida
        for (const metaNoBanco of dbGoals) {
            const metaNoSnapshot = allBathedGoalsFromSnapshot.find((g: any) => g.id === metaNoBanco.id);
            if (!metaNoSnapshot) continue; // Segurança extra

            let recipients: string[] = [];

            // 3A. Calcular Bônus Escalado (Substituição Descendente)
            const dbGoal = metaNoBanco as any;
            let finalRewardAmount = dbGoal.rewardAmount || 0;
            
            if (dbGoal.rewardTiers && Array.isArray(dbGoal.rewardTiers)) {
                // Ordenação defensiva
                const tiers = [...dbGoal.rewardTiers].sort((a, b) => b.threshold - a.threshold);
                for (const tier of tiers) {
                    const realProgress = (metaNoSnapshot.achieved / metaNoSnapshot.target) * 100;
                    if (realProgress >= tier.threshold) {
                        finalRewardAmount = tier.rewardAmount;
                        break; // Para na maior faixa superada
                    }
                }
            }

            if (finalRewardAmount <= 0) continue; // Pula metas sem prêmio financeiro final

            // 3B. Definir Elegibilidade Restrita e Explícita
            if (dbGoal.userId) {
                // META INDIVIDUAL: Apenas o dono recebe.
                recipients = [dbGoal.userId];
            } else if (dbGoal.teamId) {
                // META DE TIME: Membros ativos NO MÊS fechado.
                // SECURITY FIX: Verify team belongs to this store before querying members
                const team = await tx.team.findFirst({
                    where: { id: dbGoal.teamId, storeId },
                    select: { id: true }
                });

                if (!team) {
                    recipients = []; // Team not found or doesn't belong to this store
                } else {
                    const members = await tx.teamMember.findMany({
                        where: {
                            teamId: dbGoal.teamId,
                            createdAt: { lte: endOfMonth },
                            OR: [
                                { leftAt: null },
                                { leftAt: { gt: endOfMonth } } // Saiu depois do fim do mês
                            ]
                        },
                        select: { userId: true }
                    });
                    recipients = members.map(m => m.userId);
                }
            } else {
                // META GLOBAL DE LOJA: Todos os usuários ativos da loja
                // SECURITY FIX: Filter only active users (not inactive/fired)
                const activeUsers = await tx.user.findMany({
                    where: {
                        storeId,
                        isActive: true, // SECURITY: Only active employees receive bonus
                    },
                    select: { id: true }
                });
                recipients = activeUsers.map(u => u.id);
            }

            // 3B. Garantia de Idempotência e Inserção Escalonada
            for (const userId of recipients) {
                // Checagem prévia como recomendado no Plano (não falhar por constraint exception como fluxo normal)
                const existingBonus = await tx.commission.findFirst({
                    where: {
                        storeId,
                        goalId: metaNoBanco.id,
                        userId: userId,
                        period: periodStr
                    }
                });

                if (!existingBonus) {
                    await tx.commission.create({
                        data: {
                            storeId,
                            userId,
                            amount: finalRewardAmount,
                            status: 'PENDING',
                            baseValue: metaNoSnapshot.achieved,
                            goalId: dbGoal.id,
                            period: periodStr,
                        } as any
                    });
                }
            }
        }
    }
}

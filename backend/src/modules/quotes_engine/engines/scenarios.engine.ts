import { prisma } from '../../../config/database.js';
import { CalculatedScenario } from '../types/quotes.types.js';

export class ScenariosEngine {
    /**
     * Sincroniza os cenários de um orçamento de forma não destrutiva (Upsert)
     */
    static async syncScenarios(tx: any, quoteId: string, storeId: string, scenarios: CalculatedScenario[]) {
        // 1. Buscar cenários atuais para saber quais deletar
        const currentScenarios = await tx.quoteScenario.findMany({
            where: { quoteId, storeId },
            select: { id: true },
            take: 100
        });

        const inputScenarioIds = scenarios.map(s => s.id).filter(id => !!id);
        const scenariosToDelete = currentScenarios
            .filter((s: any) => !inputScenarioIds.includes(s.id))
            .map((s: any) => s.id);

        // 2. Deletar cenários removidos
        if (scenariosToDelete.length > 0) {
            await tx.quoteScenario.deleteMany({
                where: { id: { in: scenariosToDelete }, storeId }
            });
        }

        // 3. Upsert de cada cenário
        for (const scenario of scenarios) {
            const scenarioData = {
                storeId,
                name: scenario.name,
                isRecommended: scenario.isRecommended,
                grossAmount: scenario.grossAmount,
                discount: scenario.discount,
                netAmount: scenario.netAmount,
                profit: scenario.profit,
                margin: scenario.margin,
            };

            let scenarioRecord: any;

            if (scenario.id) {
                // Update cenário existente
                scenarioRecord = await tx.quoteScenario.update({
                    where: { id: scenario.id, storeId },
                    data: scenarioData
                });
            } else {
                // Create novo cenário
                scenarioRecord = await tx.quoteScenario.create({
                    data: {
                        ...scenarioData,
                        quoteId
                    }
                });
            }

            // 4. Sincronizar itens do cenário
            await this.syncItems(tx, scenarioRecord.id, storeId, scenario.items);
        }
    }

    /**
     * Sincroniza os itens de um cenário (sempre limpa e recria pela simplicidade do item)
     * Itens não costumam ter referências externas críticas
     */
    private static async syncItems(tx: any, scenarioId: string, storeId: string, items: any[]) {
        // Deleta itens atuais do cenário
        await tx.quoteItem.deleteMany({ // Nome correto no schema é QuoteItem
            where: { scenarioId, storeId }
        });

        // Cria novos itens
        if (items.length > 0) {
            await tx.quoteItem.createMany({
                data: items.map(item => ({
                    storeId,
                    scenarioId,
                    type: item.type,
                    productId: item.productId,
                    description: item.description,
                    quantity: item.quantity,
                    price: item.price,
                    costPrice: item.costPrice,
                    discount: item.discount
                }))
            });
        }
    }
}

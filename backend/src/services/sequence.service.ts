import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../config/logger.js';

export type SequenceType = 'OS' | 'SALE' | 'QUOTE';

export class SequenceService {
    /**
     * Retorna o próximo número sequencial para um determinado tipo em uma loja.
     *
     * ⚠️ CRÍTICO: Usa UPSERT atômico via SQL raw para evitar race conditions.
     * O Prisma upsert() normal NÃO é verdadeiramente atômico em concorrência alta.
     * Esta implementação usa INSERT ... ON CONFLICT DO UPDATE SET col = col + 1
     * que é atômico no PostgreSQL.
     *
     * @param tx Prisma Transaction Client
     * @param storeId ID da Loja (Tenant)
     * @param type Tipo de Sequência (OS, VENDA, ORÇAMENTO)
     * @returns Próximo número (Integer)
     */
    static async getNextNumber(tx: any, storeId: string, type: SequenceType): Promise<number> {
        if (!storeId) throw new AppError('storeId é obrigatório para gerar sequência', 500);

        try {
            switch (type) {
                case 'OS': {
                    // UPSERT atômico: INSERT ou UPDATE atômico com incremento
                    const [result]: [{ lastNumber: number }] = await tx.$queryRaw`
                        INSERT INTO "OSSequence" (id, "storeId", "lastNumber")
                        VALUES (gen_random_uuid()::text, ${storeId}::text, 1)
                        ON CONFLICT ("storeId")
                        DO UPDATE SET "lastNumber" = "OSSequence"."lastNumber" + 1
                        RETURNING "lastNumber"
                    `;
                    return result.lastNumber;
                }
                case 'SALE': {
                    const [result]: [{ lastNumber: number }] = await tx.$queryRaw`
                        INSERT INTO "SaleSequence" (id, "storeId", "lastNumber")
                        VALUES (gen_random_uuid()::text, ${storeId}::text, 1)
                        ON CONFLICT ("storeId")
                        DO UPDATE SET "lastNumber" = "SaleSequence"."lastNumber" + 1
                        RETURNING "lastNumber"
                    `;
                    return result.lastNumber;
                }
                case 'QUOTE': {
                    const [result]: [{ lastNumber: number }] = await tx.$queryRaw`
                        INSERT INTO "QuoteSequence" (id, "storeId", "lastNumber")
                        VALUES (gen_random_uuid()::text, ${storeId}::text, 1)
                        ON CONFLICT ("storeId")
                        DO UPDATE SET "lastNumber" = "QuoteSequence"."lastNumber" + 1
                        RETURNING "lastNumber"
                    `;
                    return result.lastNumber;
                }
                default:
                    throw new AppError(`Tipo de sequência desconhecido: ${type}`);
            }
        } catch (error: any) {
            logger.error(`[SequenceService] Falha crítica no sequenciamento [${type}] storeId=${storeId}`, {
                code: error.code,
                meta: error.meta,
                message: error.message?.substring(0, 200)
            });

            // AUTO-RECOVERY: recalcula o MAX real do banco e sincroniza o sequence
            if (type === 'OS') {
                const max = await tx.serviceOrder.aggregate({ where: { storeId }, _max: { osNumber: true } });
                const nextNum = (max._max.osNumber || 0) + 1;

                await tx.$queryRaw`
                    INSERT INTO "OSSequence" (id, "storeId", "lastNumber")
                    VALUES (gen_random_uuid()::text, ${storeId}::text, ${nextNum})
                    ON CONFLICT ("storeId") DO UPDATE SET "lastNumber" = ${nextNum}
                `;

                logger.warn(`[SequenceService] OSSequence auto-corrigido: nextNum=${nextNum} storeId=${storeId}`);
                return nextNum;
            }

            if (type === 'SALE') {
                const max = await tx.sale.aggregate({ where: { storeId }, _max: { number: true } });
                const nextNum = (max._max.number || 0) + 1;

                await tx.$queryRaw`
                    INSERT INTO "SaleSequence" (id, "storeId", "lastNumber")
                    VALUES (gen_random_uuid()::text, ${storeId}::text, ${nextNum})
                    ON CONFLICT ("storeId") DO UPDATE SET "lastNumber" = ${nextNum}
                `;

                logger.warn(`[SequenceService] SaleSequence auto-corrigido: nextNum=${nextNum} storeId=${storeId}`);
                return nextNum;
            }

            throw new AppError(`Erro ao gerar fluxo numérico contínuo para tipo de sequência ${type}`, 500);
        }
    }

    /**
     * Sincroniza todos os sequences de uma loja com os valores reais do banco.
     * Útil para corrigir dessincronizações causadas por imports, migrations ou bugs de sequence.
     */
    static async resyncAllSequences(storeId: string): Promise<{ os: number; sale: number; quote: number }> {
        const [maxOS, maxSale, maxQuote] = await Promise.all([
            prisma.serviceOrder.aggregate({ where: { storeId }, _max: { osNumber: true } }),
            prisma.sale.aggregate({ where: { storeId }, _max: { number: true } }),
            prisma.quote.aggregate({ where: { storeId }, _max: { number: true } }),
        ]);

        const osNum = maxOS._max.osNumber || 0;
        const saleNum = maxSale._max.number || 0;
        const quoteNum = maxQuote._max.number || 0;

        // Usar transação para garantir atomicidade
        await prisma.$transaction([
            prisma.oSSequence.upsert({
                where: { storeId },
                update: { lastNumber: osNum },
                create: { storeId, lastNumber: osNum },
            }),
            prisma.saleSequence.upsert({
                where: { storeId },
                update: { lastNumber: saleNum },
                create: { storeId, lastNumber: saleNum },
            }),
            prisma.quoteSequence.upsert({
                where: { storeId },
                update: { lastNumber: quoteNum },
                create: { storeId, lastNumber: quoteNum },
            }),
        ]);

        logger.info(`[SequenceService] Sequences sincronizados para storeId=${storeId}`, {
            os: osNum, sale: saleNum, quote: quoteNum
        });

        return { os: osNum, sale: saleNum, quote: quoteNum };
    }
}

import { QuotesService } from '../src/modules/quotes_engine/services/quotes.service.js';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// IDs REAIS ENCONTRADOS NO DB
const storeId = 'cmmce2iqg00001ydiwantpsoq';
const sellerId = 'cmmce2ish00021ydi567sngi4';
const productId = 'cmmcveadk000n1y96jn3xfn8z';

async function runAudit() {
    console.log('🚀 INICIANDO AUDITORIA FORENSE (RELA) - QUOTES ENGINE');
    const startMemory = process.memoryUsage().heapUsed / 1024 / 1024;

    try {
        // 0. Garantir um cliente
        let client = await prisma.client.findFirst({ where: { storeId } });
        if (!client) {
            client = await prisma.client.create({
                data: {
                    storeId,
                    name: 'Cliente Audit',
                    phone: '11999999999',
                    cpfCnpj: '00000000000'
                }
            });
        }
        const clientId = client.id;

        // 1. Preview
        console.time('1. Preview');
        await QuotesService.calculateEngine(storeId, {
            scenarios: [{
                name: 'Cenário Audit',
                items: [
                    { type: 'PRODUCT', productId, description: 'Produto Teste', quantity: 2, price: 5000 },
                    { type: 'SERVICE', description: 'Mão de Obra', quantity: 1, price: 15000 }
                ]
            }]
        });
        console.timeEnd('1. Preview');

        // 2. Create
        console.time('2. Create');
        const quote = await QuotesService.create(storeId, sellerId, {
            clientId,
            deviceBrand: 'Apple',
            deviceModel: 'iPhone 13',
            scenarios: [{
                name: 'Cenário A',
                isRecommended: true,
                items: [
                    { type: 'PRODUCT', productId, description: 'Tela', quantity: 1, price: 80000 }
                ]
            }]
        });
        console.timeEnd('2. Create');
        console.log(`✅ Orçamento criado: #${quote.number} (ID: ${quote.id})`);

        // 3. Update
        console.time('3. Update');
        const quoteWithScenarios = await QuotesService.getById(storeId, quote.id);
        const firstScenarioId = (quoteWithScenarios as any).scenarios?.[0]?.id;

        await QuotesService.update(storeId, quote.id, {
            id: quote.id,
            clientId,
            scenarios: [
                {
                    id: firstScenarioId,
                    name: 'Cenário A Atualizado',
                    items: [
                        { type: 'PRODUCT', productId, description: 'Tela Premium', quantity: 1, price: 85000 }
                    ]
                }
            ]
        });
        console.timeEnd('3. Update');

        // 4. Conversion
        console.time('4. Conversion');
        const fullQuote = await QuotesService.getById(storeId, quote.id);
        const scenarioId = fullQuote.scenarios[0].id;
        const os = await QuotesService.convertToOrder(storeId, quote.id, sellerId, scenarioId);
        console.timeEnd('4. Conversion');
        console.log(`✅ OS Gerada: ${(os as any).osNumber || os.id}`);

        // 5. Metrics
        console.time('5. Metrics (Combined)');
        await Promise.all([
            QuotesService.getDashboardStats(storeId),
            QuotesService.getPipelineData(storeId)
        ]);
        console.timeEnd('5. Metrics (Combined)');

        const endMemory = process.memoryUsage().heapUsed / 1024 / 1024;
        console.log('---------------------------------------');
        console.log(`📊 Heap Memory Variation: ${(endMemory - startMemory).toFixed(2)} MB`);
        console.log('✅ AUDITORIA CONCLUÍDA COM SUCESSO');

    } catch (error) {
        console.error('❌ ERRO NA AUDITORIA:', error);
    } finally {
        await prisma.$disconnect();
    }
}

runAudit();

import { prisma } from './backend/src/config/database.js';
import { warrantyService } from './backend/src/modules/warranties/warranty.service.js';

async function runPerformanceTest() {
    console.log('🚀 Iniciando Simulação de Performance — Módulo de Garantias');

    // 1. Setup: Criar loja de teste
    const store = await prisma.store.create({
        data: {
            name: 'Performance Test Store',
            slug: 'perf-test-' + Date.now(),
            plan: 'PROFESSIONAL'
        }
    });

    const clientId = (await prisma.client.create({
        data: {
            storeId: store.id,
            name: 'Test Client',
            phone: '11999999999'
        }
    })).id;

    async function seedWarranties(count: number) {
        console.log(`\n📦 Semeando ${count} garantias...`);
        const batchSize = 1000;
        const batches = Math.ceil(count / batchSize);

        for (let i = 0; i < batches; i++) {
            const currentBatchSize = Math.min(batchSize, count - i * batchSize);
            const data = Array.from({ length: currentBatchSize }).map((_, j) => ({
                storeId: store.id,
                clientId,
                type: 'SERVICE' as any,
                description: `Warranty ${i * batchSize + j}`,
                endDate: new Date(Date.now() + Math.random() * 90 * 24 * 60 * 60 * 1000), // Random expiry up to 90 days
                status: 'ACTIVE' as any,
            }));

            await prisma.warranty.createMany({ data });
        }
    }

    async function measureList(label: string) {
        const start = Date.now();
        const startMem = process.memoryUsage().heapUsed;

        const result = await warrantyService.list(store.id, 1, 10);

        const end = Date.now();
        const endMem = process.memoryUsage().heapUsed;

        console.log(`${label}:`);
        console.log(`- Tempo: ${end - start}ms`);
        console.log(`- Memória Heap Delta: ${((endMem - startMem) / 1024 / 1024).toFixed(2)}MB`);
        console.log(`- Total de Registros: ${result.pagination.total}`);
    }

    try {
        // Teste 1: 100 registros
        await seedWarranties(100);
        await measureList('Cenário 100 garantias');

        // Teste 2: 1000 registros
        await seedWarranties(900);
        await measureList('Cenário 1000 garantias');

        // Teste 3: 10.000 registros
        await seedWarranties(9000);
        await measureList('Cenário 10.000 garantias');

    } catch (error) {
        console.error('❌ Erro no teste:', error);
    } finally {
        // Cleanup
        console.log('\n🧹 Limpando dados de teste...');
        await prisma.warranty.deleteMany({ where: { storeId: store.id } });
        await prisma.client.deleteMany({ where: { storeId: store.id } });
        await prisma.store.delete({ where: { id: store.id } });
        process.exit(0);
    }
}

runPerformanceTest();

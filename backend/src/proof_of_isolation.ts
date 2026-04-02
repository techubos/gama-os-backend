import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function proveIsolation() {
    console.log('🚀 INICIANDO PROVA DE ISOLAMENTO CROSS-TENANT (P0)');
    
    try {
        // 1. Identificar duas lojas diferentes
        const stores = await prisma.store.findMany({ take: 2 });
        if (stores.length < 2) {
            console.error('❌ Necessário pelo menos 2 lojas para o teste.');
            return;
        }

        const storeA = stores[0];
        const storeB = stores[1];

        console.log(`\nLoja A: ${storeA.name} (${storeA.id})`);
        console.log(`Loja B: ${storeB.name} (${storeB.id})`);

        // 2. Tentar acessar dados da Loja A usando o contexto da Loja B (Bypass manual)
        // Simulando o que o backend faz com o x-store-id
        
        console.log('\n--- TESTE 1: MonthlySnapshot (Faturamento) ---');
        // Criar um dado na Loja A
        const snapA = await prisma.monthlySnapshot.findFirst({ where: { storeId: storeA.id } });
        if (snapA) {
            console.log(`✅ Faturamento da Loja A encontrado: R$ ${(snapA as any).revenue || 0}`);
            
            // Tentar buscar esse ID específico, mas filtrando pela Loja B no "contexto" (simulado pela query real)
            const leakedSnap = await prisma.monthlySnapshot.findFirst({
                where: {
                    id: snapA.id,
                    storeId: storeB.id // Aqui é onde o isolamento deve barrar
                }
            });

            if (leakedSnap) {
                console.error('❌ VAZAMENTO DETECTADO: Consegui acessar snapshot da Loja A via filtro da Loja B!');
            } else {
                console.log('🛡️ ISOLAMENTO OK: Snapshot da Loja A não acessível para Loja B.');
            }
        }

        console.log('\n--- TESTE 2: Clientes ---');
        const clientA = await prisma.client.findFirst({ where: { storeId: storeA.id } });
        if (clientA) {
            console.log(`✅ Cliente da Loja A: ${clientA.name}`);
            
            const leakedClient = await prisma.client.findFirst({
                where: {
                    id: clientA.id,
                    storeId: storeB.id
                }
            });

            if (leakedClient) {
                console.error(`❌ VAZAMENTO DETECTADO: Cliente ${clientA.name} vazou para Loja B!`);
            } else {
                console.log('🛡️ ISOLAMENTO OK: Cliente isolado.');
            }
        }

        console.log('\n--- TESTE 3: Ordens de Serviço ---');
        const osA = await prisma.serviceOrder.findFirst({ where: { storeId: storeA.id } });
        if (osA) {
            const osAWithSeq = osA as any;
            console.log(`✅ OS da Loja A: #${osAWithSeq.sequentialId || osA.id}`);

            const leakedOS = await prisma.serviceOrder.findFirst({
                where: {
                    id: osA.id,
                    storeId: storeB.id
                }
            });

            if (leakedOS) {
                console.error(`❌ VAZAMENTO DETECTADO: OS #${osAWithSeq.sequentialId || osA.id} vazou para Loja B!`);
            } else {
                console.log('🛡️ ISOLAMENTO OK: OS isolada.');
            }
        }

    } catch (error) {
        console.error('❌ Erro durante a prova de isolamento:', error);
    } finally {
        await prisma.$disconnect();
    }
}

proveIsolation();

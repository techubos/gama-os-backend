import { prisma } from '../src/config/database.js';
import { ExpirationEngine } from '../src/modules/warranty_engine/engines/expiration.engine.js';

/**
 * Script de Worker de Expiração de Garantias
 * Deve ser executado via Cron (ex: diariamente às 00:01)
 * 
 * Uso: tsx scripts/warranty-expiration-worker.ts
 */
async function runWorker() {
    console.log('[WARRANTY WORKER] Iniciando processamento de expirações...');
    const startTime = Date.now();

    try {
        // Buscar todas as stores ativas
        const stores = await prisma.store.findMany({
            select: { id: true, name: true }
        });

        let totalExpired = 0;

        for (const store of stores) {
            console.log(`[WARRANTY WORKER] Processando Store: ${store.name} (${store.id})`);
            const count = await ExpirationEngine.processExpirations(store.id);
            totalExpired += count;
        }

        const duration = (Date.now() - startTime) / 1000;
        console.log(`[WARRANTY WORKER] Sucesso! ${totalExpired} garantias expiradas em ${duration}s.`);
        process.exit(0);
    } catch (error) {
        console.error('[WARRANTY WORKER] ERRO CRÍTICO:', error);
        process.exit(1);
    }
}

runWorker();

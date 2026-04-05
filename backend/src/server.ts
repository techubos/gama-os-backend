// server.ts - MODO DE SEGURANÇA MÁXIMA (DYNAMIC ONLY)
// Este arquivo não contém NENHUM import estático dos módulos do sistema para evitar deadlocks de carregamento.

async function boot() {
    try {
        console.log('--- GAMA OS BOOT SEQUENCE START ---');

        // 1. Carregar configuração e logs
        const { env } = await import('./config/env.js');
        const { logger } = await import('./config/logger.js');
        const { initMetrics } = await import('./monitoring/metrics.js');

        logger.info('Starting GAMA OS Bootstrap...');

        // 2. Inicializar métricas
        initMetrics();

        // 3. Conectar Infraestrutura
        const { prisma } = await import('./config/database.js');
        const { redis } = await import('./config/redis.js');

        await prisma.$connect();
        logger.info('Database connected');

        const redisPing = await redis.ping();
        logger.info(`Redis connected: ${redisPing}`);

        // 4. Carregar App e Rotas
        console.log('[DEBUG] Iniciando carregamento do app.ts...');
        const { app, setupRoutes } = await import('./app.js');
        console.log('[DEBUG] app.js carregado com sucesso');
        console.log('[DEBUG] app.js carregado com sucesso');
        await setupRoutes();
        logger.info('App and Routes loaded');

        // 5. Carregar Periféricos (Listeners, Workers, Schedulers)
        logger.info('Loading peripheral systems...');
        
        console.log('[DEBUG] Carregando event listeners...');
        await import('./events/listeners/index.js');
        console.log('[DEBUG] Event listeners carregados');
        
        console.log('[DEBUG] Carregando queue workers...');
        await import('./queue/workers/index.js');
        console.log('[DEBUG] Queue workers carregados');
        
        console.log('[DEBUG] Carregando warranty expiration worker...');
        await import('./workers/warranty-expiration.worker.js');
        console.log('[DEBUG] Warranty worker carregado');

        console.log('[DEBUG] Carregando scheduler...');
        const { setupScheduler } = await import('./workers/scheduler.js');
        await setupScheduler();
        console.log('[DEBUG] Scheduler configurado');
        
        logger.info('Peripheral systems initialized');

        // 6. Start Server
        app.listen(env.PORT, () => {
            logger.info(`🚀 GAMA OS API running on port ${env.PORT}`, {
                environment: env.NODE_ENV,
                port: env.PORT,
            });
        });

        // Graceful shutdown local
        const shutdown = async (signal: string) => {
            logger.info(`${signal} received. Shutting down gracefully...`);
            await prisma.$disconnect();
            await redis.quit();
            process.exit(0);
        };

        process.on('SIGTERM', () => shutdown('SIGTERM'));
        process.on('SIGINT', () => shutdown('SIGINT'));

    } catch (error) {
        console.error('FATAL SYSTEM BOOT ERROR:', error);
        process.exit(1);
    }
}

// Capturar erros globais de parsing/unhandled antes mesmo do boot
process.on('unhandledRejection', (reason) => {
    console.error('CRITICAL: Unhandled Rejection at top-level', reason);
});

process.on('uncaughtException', (error) => {
    console.error('CRITICAL: Uncaught Exception at top-level', error);
    process.exit(1);
});

// Chutando o boot
boot();

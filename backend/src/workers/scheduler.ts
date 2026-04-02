import { warrantyQueue } from "../lib/queue";

/**
 * Agendador de tarefas recorrentes para o Motor de Garantias
 */
async function setupScheduler() {
    console.log('[SCHEDULER] Configurando tarefas agendadas...');

    try {
        // Remover job existente para evitar duplicatas se o cron mudar
        const repeatableJobs = await warrantyQueue.getRepeatableJobs();
        for (const job of repeatableJobs) {
            if (job.name === 'expire-warranties-daily') {
                await warrantyQueue.removeRepeatableByKey(job.key);
            }
        }

        // Adicionar job recorrente para expiração diária às 02:00
        await warrantyQueue.add(
            "expire-warranties-daily",
            {},
            {
                repeat: {
                    pattern: "0 2 * * *", // Diariamente às 02:00
                },
                jobId: "warranty_expiration_daily" // ID fixo para evitar múltiplas instâncias
            }
        );

        console.log('[SCHEDULER] Job de expiração diária agendado com sucesso (02:00).');
    } catch (error) {
        console.error('[SCHEDULER] Erro ao agendar tarefas:', error);
    }
}

// export default setupScheduler;
export { setupScheduler };

import { warrantyQueue, trialQueue } from "../lib/queue";
import { logger } from "../config/logger.js";
import { scheduleTrialNotificationsJob } from "../queue/workers/trial-notifications.worker.js";

/**
 * Agendador de tarefas recorrentes para o Motor de Garantias e Trials
 */
async function setupScheduler() {
    logger.info('[SCHEDULER] Configurando tarefas agendadas...');

    try {
        // ========== WARRANTY EXPIRATION ==========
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
                jobId: "warranty_expiration_daily"
            }
        );

        logger.info('[SCHEDULER] Job de expiração de garantias agendado (02:00).');

        // ========== TRIAL EXPIRATION ==========
        // Remover job existente para evitar duplicatas
        const trialRepeatable = await trialQueue.getRepeatableJobs();
        for (const job of trialRepeatable) {
            if (job.name === 'expire-trials-daily') {
                await trialQueue.removeRepeatableByKey(job.key);
            }
        }

        // Adicionar job recorrente para expiração de trials às 00:30
        await trialQueue.add(
            "expire-trials-daily",
            {},
            {
                repeat: {
                    pattern: "30 0 * * *", // Diariamente às 00:30
                },
                jobId: "trial_expiration_daily"
            }
        );

        logger.info('[SCHEDULER] Job de expiração de trials agendado (00:30).');

        // ========== TRIAL NOTIFICATIONS ==========
        await scheduleTrialNotificationsJob();
        logger.info('[SCHEDULER] Job de notificações de trial agendado (09:00).');

        logger.info('[SCHEDULER] Todas as tarefas recorrentes configuradas.');

    } catch (error) {
        logger.error('[SCHEDULER] Erro ao agendar tarefas:', error);
    }
}

// export default setupScheduler;
export { setupScheduler };

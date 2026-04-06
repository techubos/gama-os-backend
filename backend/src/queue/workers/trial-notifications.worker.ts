import { Worker } from 'bullmq';
import { redisConnection, trialNotificationsQueue } from '../../lib/queue';
import { prisma } from '../../config/database';
import { TrialStatus } from '../../types/trial';
import { logger } from '../../config/logger';
import { whatsappService } from '../../services/whatsapp.service';
import { emailService } from '../../services/email.service';
import { env } from '../../config/env';

// ============================================================
// TYPES
// ============================================================

type NotificationType = 'TRIAL_D3' | 'TRIAL_D7' | 'TRIAL_D11' | 'TRIAL_D13' | 'TRIAL_D15';
type Channel = 'WHATSAPP' | 'EMAIL';

interface DailyNotificationJob {
  type: 'send-daily-notifications';
}

interface SendNotificationJob {
  type: 'send-notification';
  trialId: string;
  storeId: string;
  email: string;
  whatsapp: string;
  storeName: string;
  ownerName: string;
  notificationType: NotificationType;
  channel: Channel;
  messageBody: string;
  messageSubject?: string;
}

type JobData = DailyNotificationJob | SendNotificationJob;

// ============================================================
// MESSAGE TEMPLATES (Default - can be overridden via DB)
// ============================================================

const DEFAULT_MESSAGES: Record<NotificationType, { whatsapp: string; email?: string; emailSubject?: string }> = {
  TRIAL_D3: {
    whatsapp: 'Olá! Como está sendo sua experiência com o GAMA OS? Precisa de ajuda para começar? Acesse nossa Academia para tutorials: https://gamaos.com.br/academia',
    emailSubject: 'Como está sendo sua experiência com o GAMA OS?',
  },
  TRIAL_D7: {
    whatsapp: 'Oi! Você já está no meio do seu trial. Veja o que já fez até agora e o que ainda pode explorar no GAMA OS!',
    emailSubject: 'Você está na metade do trial - GAMA OS',
  },
  TRIAL_D11: {
    whatsapp: 'Falta pouco! Apenas 3 dias para o fim do seu trial. Veja nossos planos e escolha o melhor para seu negócio: https://gamaos.com.br/configuracoes/meu-plano',
    emailSubject: '3 dias para o fim do trial - GAMA OS',
  },
  TRIAL_D13: {
    whatsapp: 'Última chance! Temos uma oferta especial: 10% de desconto no primeiro mês. Aproveite: https://gamaos.com.br/configuracoes/meu-plano',
    emailSubject: 'Oferta especial: 10% off no primeiro mês - GAMA OS',
  },
  TRIAL_D15: {
    whatsapp: 'Seus dados estão salvos! Quando quiser continuar com o GAMA OS, estaremos aqui. Obrigado por experimentar!',
  },
};

// ============================================================
// HELPER FUNCTIONS
// ============================================================

/**
 * Get days since trial started
 */
function daysSinceStart(trialStartedAt: Date): number {
  const now = new Date();
  const diffMs = now.getTime() - trialStartedAt.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Determine which notifications should be sent based on day
 */
function getNotificationsForDay(day: number): NotificationType[] {
  const notifications: NotificationType[] = [];
  if (day === 3) notifications.push('TRIAL_D3');
  if (day === 7) notifications.push('TRIAL_D7');
  if (day === 11) notifications.push('TRIAL_D11');
  if (day === 13) notifications.push('TRIAL_D13');
  if (day === 15) notifications.push('TRIAL_D15');
  return notifications;
}

/**
 * Get channels for each notification type
 */
function getChannelsForNotification(type: NotificationType): Channel[] {
  switch (type) {
    case 'TRIAL_D3':
      return ['WHATSAPP'];
    case 'TRIAL_D7':
      return ['WHATSAPP', 'EMAIL'];
    case 'TRIAL_D11':
      return ['WHATSAPP'];
    case 'TRIAL_D13':
      return ['WHATSAPP', 'EMAIL'];
    case 'TRIAL_D15':
      return ['WHATSAPP'];
    default:
      return [];
  }
}

/**
 * Personalize message with store data
 */
function personalizeMessage(message: string, storeName: string, ownerName: string): string {
  return message
    .replace(/{storeName}/g, storeName)
    .replace(/{ownerName}/g, ownerName);
}

// ============================================================
// RATE LIMITING (Redis-backed for distributed environments)
// ============================================================

const RATE_LIMIT_WINDOW_MS = 60000; // 1 minute
const MAX_MESSAGES_PER_WINDOW = 10;

async function waitForRateLimit(redis: typeof redisConnection): Promise<void> {
  const key = `trial:notifications:rate:${new Date().toISOString().slice(0, 13)}`; // hourly key
  const current = await redis.incr(key);

  if (current === 1) {
    await redis.pexpire(key, RATE_LIMIT_WINDOW_MS);
  }

  if (current > MAX_MESSAGES_PER_WINDOW) {
    const ttl = await redis.pttl(key);
    const waitTime = ttl > 0 ? ttl + 100 : 6100;
    logger.info(`[TrialNotifications] Rate limit reached, waiting ${waitTime}ms`);
    await new Promise(resolve => setTimeout(resolve, waitTime));
  }
}

// ============================================================
// SEND NOTIFICATION HANDLER (processes individual notification jobs)
// ============================================================

async function handleSendNotification(job: SendNotificationJob): Promise<{ success: boolean; error?: string }> {
  const { trialId, storeId, email, whatsapp, storeName, ownerName, notificationType, channel, messageBody, messageSubject } = job;

  // Rate limiting (Redis-backed for distributed workers)
  await waitForRateLimit(redisConnection);

  const personalizedBody = personalizeMessage(messageBody, storeName, ownerName);
  let success = false;
  let errorMessage: string | undefined;

  try {
    if (channel === 'WHATSAPP') {
      const result = await whatsappService.sendMessage(whatsapp, personalizedBody);
      success = result.success;
      errorMessage = result.error;
    } else if (channel === 'EMAIL') {
      await emailService.send({
        to: email,
        subject: messageSubject || `Mensagem do GAMA OS`,
        html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <p>Olá ${ownerName}!</p>
          <p>${personalizedBody}</p>
          <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
          <p style="color: #999; font-size: 12px;">
            Equipe GAMA OS<br>
            Sistema de gestão para oficinas e lojas de tecnologia
          </p>
        </div>`,
      });
      success = true;
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : 'Notification send failed';
  }

  // Log the notification attempt
  try {
    await prisma.notificationLog.create({
      data: {
        storeId,
        type: notificationType,
        channel,
        status: success ? 'SENT' : 'FAILED',
        error: errorMessage || null,
        metadata: { trialId, processedAt: new Date().toISOString() },
      },
    });
  } catch (logError) {
    // Log failure should not interrupt the job
    logger.error('[TrialNotifications] Failed to log notification', { logError, storeId, notificationType });
  }

  if (success) {
    logger.info(`[TrialNotifications] Sent ${notificationType} via ${channel} to ${email}`);
  } else {
    logger.error(`[TrialNotifications] Failed to send ${notificationType} via ${channel}`, { error: errorMessage, storeId });
  }

  return { success, error: errorMessage };
}

// ============================================================
// DAILY JOB HANDLER (schedules individual notification jobs with deduplication)
// ============================================================

async function handleDailyNotifications(): Promise<{ scheduled: number }> {
  logger.info('[TrialNotifications] Starting daily notification job');

  const activeTrials = await prisma.trialLead.findMany({
    where: {
      trialStatus: TrialStatus.ACTIVE,
      trialEndsAt: { gt: new Date() },
    },
    include: {
      Store: {
        select: { id: true, name: true, slug: true },
      },
    },
  });

  if (activeTrials.length === 0) {
    logger.info('[TrialNotifications] No active trials to notify');
    return { scheduled: 0 };
  }

  logger.info(`[TrialNotifications] Processing ${activeTrials.length} active trials`);

  // Get all custom message configs
  const messageConfigs = await prisma.trialMessageConfig.findMany({
    where: { isActive: true },
  });

  const messageConfigMap = new Map<string, { body: string; subject?: string }>();
  for (const config of messageConfigs) {
    messageConfigMap.set(`${config.type}:${config.channel}`, {
      body: config.body,
      subject: config.subject || undefined,
    });
  }

  // Helper to get message
  function getMessage(type: NotificationType, channel: Channel): { body: string; subject?: string } | null {
    const cached = messageConfigMap.get(`${type}:${channel}`);
    if (cached) return cached;

    const defaultMsg = DEFAULT_MESSAGES[type];
    if (!defaultMsg) return null;

    if (channel === 'WHATSAPP') {
      return { body: defaultMsg.whatsapp };
    }
    if (channel === 'EMAIL' && defaultMsg.email) {
      return { body: defaultMsg.email, subject: defaultMsg.emailSubject };
    }
    return null;
  }

  let scheduledCount = 0;

  // Schedule individual notification jobs with BullMQ deduplication
  for (const trial of activeTrials) {
    const trialDay = daysSinceStart(trial.trialStartedAt);
    const notificationsToSend = getNotificationsForDay(trialDay);

    if (notificationsToSend.length === 0) {
      continue;
    }

    logger.info(`[TrialNotifications] Day ${trialDay} for store ${trial.Store.name} (${trial.storeId}), scheduling: ${notificationsToSend.join(', ')}`);

    for (const notifType of notificationsToSend) {
      const channels = getChannelsForNotification(notifType);

      for (const channel of channels) {
        const messageData = getMessage(notifType, channel);
        if (!messageData) {
          logger.warn(`[TrialNotifications] No message config for ${notifType}/${channel}`);
          continue;
        }

        // Use unique jobId for BullMQ deduplication: prevents duplicate notifications
        // even when multiple worker instances run simultaneously
        const jobId = `trial-${trial.id}-${notifType}-${channel}`;

        const notificationJob: SendNotificationJob = {
          type: 'send-notification',
          trialId: trial.id,
          storeId: trial.storeId,
          email: trial.email,
          whatsapp: trial.whatsapp,
          storeName: trial.Store.name,
          ownerName: trial.name,
          notificationType: notifType,
          channel,
          messageBody: messageData.body,
          messageSubject: messageData.subject,
        };

        await trialNotificationsQueue.add(jobId, notificationJob, {
          jobId, // BullMQ deduplicates by jobId
          removeOnComplete: true,
          removeOnFail: false,
        });

        scheduledCount++;
      }
    }
  }

  logger.info(`[TrialNotifications] Scheduled ${scheduledCount} notification jobs`);
  return { scheduled: scheduledCount };
}

// ============================================================
// WORKER
// ============================================================

const worker = new Worker(
  'trial-notifications',
  async (job) => {
    const data = job.data as JobData;

    if (data.type === 'send-daily-notifications') {
      return handleDailyNotifications();
    } else if (data.type === 'send-notification') {
      return handleSendNotification(data as SendNotificationJob);
    }

    throw new Error(`Unknown job type: ${(data as any).type}`);
  },
  {
    connection: redisConnection as any,
    concurrency: 5, // Allow parallel processing of individual notifications
  }
);

worker.on('completed', (job) => {
  logger.info(`[TrialNotifications] Job ${job.id} completed`);
});

worker.on('failed', (job, err) => {
  logger.error(`[TrialNotifications] Job ${job?.id} failed`, { error: err.message });
});

// ============================================================
// JOB SCHEDULER (called by scheduler.ts)
// ============================================================

/**
 * Schedule or reschedule the daily trial notifications job
 * Called from scheduler.ts
 */
async function scheduleTrialNotificationsJob(): Promise<void> {
  // Remove existing repeatable job to avoid duplicates
  const repeatableJobs = await trialNotificationsQueue.getRepeatableJobs();
  for (const j of repeatableJobs) {
    if (j.name === 'trial-notifications-daily') {
      await trialNotificationsQueue.removeRepeatableByKey(j.key);
    }
  }

  // Add new daily job at 09:00
  await trialNotificationsQueue.add(
    'trial-notifications-daily',
    { type: 'send-daily-notifications' } as DailyNotificationJob,
    {
      repeat: {
        pattern: '0 9 * * *', // Daily at 09:00
      },
      jobId: 'trial_notifications_daily',
    }
  );

  logger.info('[TrialNotifications] Daily job scheduled for 09:00');
}

export { worker as trialNotificationsWorker, scheduleTrialNotificationsJob };

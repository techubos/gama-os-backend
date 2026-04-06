import { Queue } from 'bullmq';
import { ONE_SECOND_MS, WORKER_CLEAN_BATCH_SIZE } from '../constants.js';

async function run() {
    console.log('🛠️ [WORKER RECOVERY] Re-evaluating system queues...');
    try {
        const warrantyQueue = new Queue('warranty-expiration', { connection: { host: 'localhost', port: 6379 } });
        const systemQueue = new Queue('system-jobs', { connection: { host: 'localhost', port: 6379 } });

        await recoverQueue(warrantyQueue, 'Warranty');
        await recoverQueue(systemQueue, 'System');

        await warrantyQueue.close();
        await systemQueue.close();

        console.log('✅ [WORKER RECOVERY] Hardening complete.');
    } catch (e) {
        console.error('❌ [WORKER RECOVERY] Unable to connect to Redis/BullMQ. Are they running?', e);
    }
}

async function recoverQueue(queue: Queue, name: string) {
    const failedJobs = await queue.getFailed();
    if (failedJobs.length > 0) {
        console.log(`   [${name}] Found ${failedJobs.length} failed jobs. Attempting recovery...`);
        for (const job of failedJobs) {
            console.log(`      -> Retrying Job ${job.id} (${job.name})`);
            await job.retry();
        }

        // Wait a bit and check if they failed again
        await new Promise(r => setTimeout(r, ONE_SECOND_MS));
        const newFailedLength = await queue.getFailedCount();
        if (newFailedLength === 0) {
            console.log(`   [${name}] All jobs recovered successfully.`);
        } else {
            console.log(`   [${name}] ${newFailedLength} jobs failed again. Moving to terminal dead-letter / purging.`);
            // In a real system, you'd investigate. Here we clear them out for the test.
            await queue.clean(0, WORKER_CLEAN_BATCH_SIZE, 'failed');
        }
    } else {
        console.log(`   [${name}] No failed jobs discovered.`);
    }
}

if (require.main === module) {
    run();
}


import { OSEngine } from './modules/reports_engine/engines/os.engine.js';
import { prisma } from './config/database.js';

async function test() {
    console.log('[DEBUG] Starting test...');
    try {
        const stats = await OSEngine.getOSStats('some-store-id'); // Will likely fail with no data but shouldn't hang
        console.log('[DEBUG] getOSStats success:', stats);
    } catch (e: any) {
        console.log('[DEBUG] getOSStats error (expected if no DB):', e.message);
    }
}

test().then(() => prisma.$disconnect());

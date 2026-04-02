import { AxiosInstance } from 'axios';
import { SIM_CONFIG } from '../sim-config.js';

export interface WorkflowResult {
    workflowId: string;
    success: boolean;
    durationMs: number;
    failedOperations: string[];
    slowEndpoints: { endpoint: string, latency: number }[];
}

export abstract class BaseWorkflow {
    protected failedOps: string[] = [];
    protected slow: { endpoint: string, latency: number }[] = [];
    protected startTime: number = 0;

    constructor(
        protected api: AxiosInstance,
        protected storeId: string,
        protected dataPool: any
    ) { }

    protected async delay() {
        const ms = Math.floor(Math.random() * (SIM_CONFIG.delayMaxMs - SIM_CONFIG.delayMinMs + 1)) + SIM_CONFIG.delayMinMs;
        await new Promise(r => setTimeout(r, ms));
    }

    protected recordCall(endpoint: string, ms: number, err?: string) {
        if (ms > 200) this.slow.push({ endpoint, latency: ms });
        if (err) this.failedOps.push(`[${endpoint}] ${err}`);
    }

    abstract execute(): Promise<WorkflowResult>;
}

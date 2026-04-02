import { BaseWorkflow, WorkflowResult } from './base.workflow.js';

export class ManagerWorkflow extends BaseWorkflow {
    async execute(): Promise<WorkflowResult> {
        this.startTime = Date.now();
        const role = 'MANAGER';

        try {
            await this.delay();

            // 1. Dashboard summary
            const t1 = Date.now();
            try {
                await this.api.get('/dashboard/stats');
                this.recordCall('GET /dashboard/stats', Date.now() - t1);
            } catch (e: any) {
                this.recordCall('GET /dashboard/stats', Date.now() - t1, e.response?.data?.error?.message || e.message);
            }

            await this.delay();

            // 2. Look up a client
            const t2 = Date.now();
            try {
                await this.api.get('/clients?page=1&limit=20&search=A');
                this.recordCall('GET /clients', Date.now() - t2);
            } catch (e: any) {
                this.recordCall('GET /clients', Date.now() - t2, e.response?.data?.error?.message || e.message);
            }

            await this.delay();

            // 3. View finance reports
            const t3 = Date.now();
            try {
                await this.api.get('/reports/sales?period=today');
                this.recordCall('GET /reports/sales', Date.now() - t3);
            } catch (e: any) {
                this.recordCall('GET /reports/sales', Date.now() - t3, e.response?.data?.error?.message || e.message);
            }

        } catch (error) {
            // Flow aborted early
        }

        return {
            workflowId: role,
            success: this.failedOps.length === 0,
            durationMs: Date.now() - this.startTime,
            failedOperations: this.failedOps,
            slowEndpoints: this.slow
        };
    }
}

import { BaseWorkflow, WorkflowResult } from './base.workflow.js';

export class TechnicianWorkflow extends BaseWorkflow {
    async execute(): Promise<WorkflowResult> {
        this.startTime = Date.now();
        const role = 'TECHNICIAN';
        let osId: string | null = null;

        try {
            await this.delay();

            // 1. Create Service Order
            const t1 = Date.now();
            let res: any;
            try {
                res = await this.api.post('/service-orders', {
                    clientId: this.dataPool.clients[this.storeId][0],
                    priority: 'NORMAL',
                    deviceBrand: 'Simulator',
                    deviceModel: 'Tech Flow Device',
                    reportedIssue: 'Tela',
                    internalNotes: 'Automated Tech flow',
                    serviceItems: [],
                    laborCost: 10000,
                    partsCost: 0,
                    discount: 0,
                    additionalCost: 0
                });
                osId = res.data?.data?.id;
                this.recordCall('POST /service-orders', Date.now() - t1);
            } catch (e: any) {
                this.recordCall('POST /service-orders', Date.now() - t1, e.response?.data?.error?.message || e.message);
                throw e; // Abort if OS creation fails
            }

            await this.delay();

            // 2. Add Parts via Status update or full payload update
            if (osId) {
                const t2 = Date.now();
                try {
                    await this.api.put(`/service-orders/${osId}`, {
                        clientId: this.dataPool.clients[this.storeId][0],
                        priority: 'HIGH',
                        deviceBrand: 'Simulator',
                        deviceModel: 'Tech Flow Device',
                        reportedIssue: 'Tela',
                        serviceItems: [
                            { productId: this.dataPool.products[this.storeId][0], quantity: 1, unitPrice: 5000 }
                        ],
                        laborCost: 15000,
                        partsCost: 5000,
                        discount: 0,
                        additionalCost: 0
                    });
                    this.recordCall('PUT /service-orders/:id', Date.now() - t2);
                } catch (e: any) {
                    this.recordCall('PUT /service-orders/:id', Date.now() - t2, e.response?.data?.error?.message || e.message);
                }

                await this.delay();

                // 3. Update Status to Finished/Delivered
                const t3 = Date.now();
                try {
                    await this.api.patch(`/service-orders/${osId}/status`, {
                        status: 'DELIVERED',
                        internalNotes: 'Done'
                    });
                    this.recordCall('PATCH /status', Date.now() - t3);
                } catch (e: any) {
                    this.recordCall('PATCH /status', Date.now() - t3, e.response?.data?.error?.message || e.message);
                }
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

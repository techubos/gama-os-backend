import { BaseWorkflow, WorkflowResult } from './base.workflow.js';

export class SellerWorkflow extends BaseWorkflow {
    async execute(): Promise<WorkflowResult> {
        this.startTime = Date.now();
        const role = 'SELLER';
        let quoteId: string | null = null;

        try {
            await this.delay();

            // 1. Create Quote
            const t1 = Date.now();
            let res: any;
            try {
                res = await this.api.post('/quotes', {
                    clientId: this.dataPool.clients[this.storeId][0],
                    items: [
                        { productId: this.dataPool.products[this.storeId][0], quantity: 1, unitPrice: 15000, discount: 0 }
                    ],
                    validUntil: new Date(Date.now() + 86400000).toISOString(),
                    discount: 0
                });
                quoteId = res.data?.data?.id;
                this.recordCall('POST /quotes', Date.now() - t1);
            } catch (e: any) {
                this.recordCall('POST /quotes', Date.now() - t1, e.response?.data?.error?.message || e.message);
                throw e; // Abort
            }

            await this.delay();

            // 2. Adjust Item in Quote
            if (quoteId) {
                const t2 = Date.now();
                try {
                    await this.api.put(`/quotes/${quoteId}`, {
                        clientId: this.dataPool.clients[this.storeId][0],
                        items: [
                            { productId: this.dataPool.products[this.storeId][0], quantity: 2, unitPrice: 12000, discount: 0 }
                        ],
                        validUntil: new Date(Date.now() + 86400000).toISOString(),
                        discount: 0
                    });
                    this.recordCall('PUT /quotes/:id', Date.now() - t2);
                } catch (e: any) {
                    this.recordCall('PUT /quotes/:id', Date.now() - t2, e.response?.data?.error?.message || e.message);
                }

                await this.delay();

                // 3. Convert Quote to Sale
                const t3 = Date.now();
                try {
                    await this.api.post(`/quotes/${quoteId}/convert`, {
                        payments: [
                            { method: 'PIX', amount: 24000, installments: 1 }
                        ]
                    });
                    this.recordCall('POST /quotes/:id/convert', Date.now() - t3);
                } catch (e: any) {
                    this.recordCall('POST /quotes/:id/convert', Date.now() - t3, e.response?.data?.error?.message || e.message);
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

import axios from 'axios';
import { StressReporter } from './stress-report';
import { STRESS_CONFIG } from './stress-config';

export class StressScenarios {
    constructor(
        private reporter: StressReporter,
        private authHeaders: Record<string, string>[],
        private dataPool: { clients: Record<string, string[]>, products: Record<string, string[]>, users: Record<string, string[]>, stores: string[] }
    ) { }

    private getRandomHeader() {
        return this.authHeaders[Math.floor(Math.random() * this.authHeaders.length)];
    }

    private getRandom<T>(arr: T[]): T {
        if (!arr || arr.length === 0) return undefined as any;
        return arr[Math.floor(Math.random() * arr.length)];
    }

    async simulateSalesLoad() {
        const header = this.getRandomHeader();
        const storeId: string = (header as any)['x-store-id'];

        if (!this.dataPool.products[storeId] || !this.dataPool.users[storeId]) return;
        const endpoint = '/sales';
        const start = Date.now();
        let success = false;
        let status = 0;
        let pld: any = {};
        let errData: any = {};

        try {
            const sellerId = this.getRandom(this.dataPool.users[storeId]);
            const productId = this.getRandom(this.dataPool.products[storeId]);
            const clientId = this.dataPool.clients[storeId] ? this.getRandom(this.dataPool.clients[storeId]) : undefined;

            pld = {
                sellerId,
                clientId,
                items: [
                    { productId, quantity: 1, unitPrice: 15000, discount: 0, isOnDemand: false }
                ],
                payments: [
                    { method: 'PIX', amount: 15000, installments: 1 }
                ],
                discount: 0
            };

            const res = await axios.post(`${STRESS_CONFIG.apiUrl}${endpoint}`, pld, { headers: { Authorization: header.Authorization } });
            status = res.status;
            success = status === 201 || status === 200;
        } catch (err: any) {
            status = err.response?.status || 500;
            errData = err.response?.data || err.message;
        } finally {
            this.reporter.recordRequest(endpoint, Date.now() - start, success, status, pld, errData);
        }
    }

    async simulateServiceOrderLoad() {
        const header = this.getRandomHeader();
        const storeId: string = (header as any)['x-store-id'];

        if (!this.dataPool.clients[storeId]) return;
        const endpoint = '/service-orders';
        const start = Date.now();
        let success = false;
        let status = 0;
        let pld: any = {};
        let errData: any = {};

        try {
            const clientId = this.getRandom(this.dataPool.clients[storeId]);
            const technicianId = this.dataPool.users[storeId] ? this.getRandom(this.dataPool.users[storeId]) : undefined;

            pld = {
                clientId,
                technicianId,
                priority: 'NORMAL',
                deviceBrand: 'Apple',
                deviceModel: 'iPhone 13',
                reportedIssue: 'Tela quebrada',
                serviceItems: [
                    { name: 'Troca de Tela', price: 45000, costPrice: 20000, quantity: 1 }
                ],
                laborCost: 10000,
                partsCost: 35000,
                discount: 0,
                additionalCost: 0
            };

            const res = await axios.post(`${STRESS_CONFIG.apiUrl}${endpoint}`, pld, { headers: { Authorization: header.Authorization } });
            status = res.status;
            success = status === 201 || status === 200;
        } catch (err: any) {
            status = err.response?.status || 500;
            errData = err.response?.data || err.message;
        } finally {
            this.reporter.recordRequest(endpoint, Date.now() - start, success, status, pld, errData);
        }
    }

    async simulateDashboardTraffic() {
        const start = Date.now();
        let success = false;
        let status = 0;
        let errData: any = {};
        const header = this.getRandomHeader();

        const endpoints = [
            '/reports/sales?period=today',
            '/quotes'
        ];
        const endpoint = this.getRandom(endpoints);

        try {
            const res = await axios.get(`${STRESS_CONFIG.apiUrl}${endpoint}`, { headers: { Authorization: header.Authorization } });
            status = res.status;
            success = status === 200;
        } catch (err: any) {
            status = err.response?.status || 500;
            errData = err.response?.data || err.message;
        } finally {
            this.reporter.recordRequest(endpoint, Date.now() - start, success, status, {}, errData);
        }
    }

    async simulateClientLookups() {
        const endpoint = '/clients?page=1&limit=20&search=Joao';
        const start = Date.now();
        let success = false;
        let status = 0;
        let errData: any = {};
        const header = this.getRandomHeader();

        try {
            const res = await axios.get(`${STRESS_CONFIG.apiUrl}${endpoint}`, { headers: { Authorization: header.Authorization } });
            status = res.status;
            success = status === 200;
        } catch (err: any) {
            status = err.response?.status || 500;
            errData = err.response?.data || err.message;
        } finally {
            this.reporter.recordRequest(endpoint, Date.now() - start, success, status, {}, errData);
        }
    }

    async simulateOSDeliveryWithFinance() {
        const header = this.getRandomHeader();
        const storeId: string = (header as any)['x-store-id'];

        if (!this.dataPool.clients[storeId]) return;
        const endpoint = '/service-orders';
        const start = Date.now();
        let success = false;
        let status = 0;
        let pld: any = {};
        let errData: any = {};

        try {
            const clientId = this.getRandom(this.dataPool.clients[storeId]);
            const technicianId = this.dataPool.users[storeId] ? this.getRandom(this.dataPool.users[storeId]) : undefined;

            // Create OS
            pld = {
                clientId,
                technicianId,
                priority: 'NORMAL',
                deviceBrand: 'Apple',
                deviceModel: 'iPhone 13',
                reportedIssue: 'Tela quebrada',
                serviceItems: [
                    { name: 'Troca de Tela', price: 45000, costPrice: 20000, quantity: 1 }
                ],
                laborCost: 10000,
                partsCost: 35000,
                discount: 0,
                additionalCost: 0
            };

            const createRes = await axios.post(`${STRESS_CONFIG.apiUrl}${endpoint}`, pld, { headers: { Authorization: header.Authorization } });
            const osId = createRes.data?.data?.id;

            if (osId) {
                // DELIVER the OS (should trigger finance)
                const deliverRes = await axios.patch(`${STRESS_CONFIG.apiUrl}${endpoint}/${osId}/status`,
                    { status: 'DELIVERED', notes: 'Stress test delivery' },
                    { headers: { Authorization: header.Authorization } }
                );

                // Verify financial transaction was created
                const txRes = await axios.get(`${STRESS_CONFIG.apiUrl}/financial/transactions?referenceId=${osId}`, {
                    headers: { Authorization: header.Authorization }
                });

                const hasTransaction = txRes.data?.data?.length > 0;
                success = deliverRes.status === 200 && hasTransaction;
                status = deliverRes.status;
            }
        } catch (err: any) {
            status = err.response?.status || 500;
            errData = err.response?.data || err.message;
        } finally {
            this.reporter.recordRequest(`${endpoint}-DELIVER-FINANCE`, Date.now() - start, success, status, pld, errData);
        }
    }

    async simulateOSCancellationNoFinance() {
        const header = this.getRandomHeader();
        const storeId: string = (header as any)['x-store-id'];

        if (!this.dataPool.clients[storeId]) return;
        const endpoint = '/service-orders';
        const start = Date.now();
        let success = false;
        let status = 0;
        let pld: any = {};
        let errData: any = {};

        try {
            const clientId = this.getRandom(this.dataPool.clients[storeId]);
            const technicianId = this.dataPool.users[storeId] ? this.getRandom(this.dataPool.users[storeId]) : undefined;

            pld = {
                clientId,
                technicianId,
                priority: 'NORMAL',
                deviceBrand: 'Apple',
                deviceModel: 'iPhone 13',
                reportedIssue: 'Test cancellation',
                serviceItems: [
                    { name: 'Troca de Tela', price: 45000, costPrice: 20000, quantity: 1 }
                ],
                laborCost: 10000,
                partsCost: 35000,
                discount: 0,
                additionalCost: 0
            };

            const createRes = await axios.post(`${STRESS_CONFIG.apiUrl}${endpoint}`, pld, { headers: { Authorization: header.Authorization } });
            const osId = createRes.data?.data?.id;

            if (osId) {
                // CANCEL the OS (should NOT trigger finance)
                const cancelRes = await axios.patch(`${STRESS_CONFIG.apiUrl}${endpoint}/${osId}/status`,
                    { status: 'CANCELLED', notes: 'Stress test cancellation' },
                    { headers: { Authorization: header.Authorization } }
                );

                // Verify NO financial transaction was created
                const txRes = await axios.get(`${STRESS_CONFIG.apiUrl}/financial/transactions?referenceId=${osId}`, {
                    headers: { Authorization: header.Authorization }
                });

                const hasTransaction = txRes.data?.data?.length > 0;
                // Success = cancelled AND no transaction
                success = cancelRes.status === 200 && !hasTransaction;
                status = cancelRes.status;
            }
        } catch (err: any) {
            status = err.response?.status || 500;
            errData = err.response?.data || err.message;
        } finally {
            this.reporter.recordRequest(`${endpoint}-CANCEL-NO-FINANCE`, Date.now() - start, success, status, pld, errData);
        }
    }
}

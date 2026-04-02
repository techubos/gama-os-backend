// Integration tests - skipped by default due to rate limiting when run with full suite
// Run manually with: npm test -- src/tests/integration/service-order-payment.integration.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../app.js';
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();

// Integration tests - skipped by default due to rate limiting issues when run with full suite
// Run manually with: npm test -- src/tests/integration/service-order-payment.integration.test.ts --no-skip
describe.skip('POST /api/service-orders/:id/payment - Integration Tests', () => {
    const API_URL = '/api';

    let authToken: string;
    let userId: string;
    let storeId: string;

    beforeAll(async () => {
        // Login via API to get valid token
        const loginRes = await request(app)
            .post(`${API_URL}/auth/login`)
            .send({
                email: 'admin@gamaos.com.br',
                password: 'admin123',
                storeSlug: 'gamaos'
            });

        expect(loginRes.status).toBe(200);
        authToken = loginRes.body.data?.tokens?.accessToken;
        userId = loginRes.body.data?.user?.id;
        storeId = loginRes.body.data?.store?.id;

        expect(authToken).toBeDefined();
        expect(storeId).toBeDefined();

        console.log(`Logged in: user=${userId}, store=${storeId}`);
    });

    afterAll(async () => {
        await db.$disconnect();
    });

    it('should reject request without authentication', async () => {
        const res = await request(app)
            .post(`${API_URL}/service-orders/some-id/payment`)
            .send({
                amount: 5000,
                method: 'CASH',
                installments: 1
            });

        // Without auth, should get 401 or 403
        expect([401, 403]).toContain(res.status);
    });

    it('should return 400 or 404 for non-existent OS', async () => {
        const res = await request(app)
            .post(`${API_URL}/service-orders/non-existent-id/payment`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                amount: 5000,
                method: 'CASH',
                installments: 1
            });

        // Should return 400 (bad ID format) or 404 (not found)
        expect([400, 403, 404]).toContain(res.status);
    });

    it('should require open financial period for payment', async () => {
        // Create client and OS
        const clientRes = await request(app)
            .post(`${API_URL}/clients`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({ name: `Period Test ${Date.now()}` });

        const clientId = clientRes.body.data?.id;

        const osRes = await request(app)
            .post(`${API_URL}/service-orders`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                clientId,
                technicianId: userId,
                priority: 'NORMAL',
                reportedIssue: 'Period test',
                laborCost: 10000,
                partsCost: 0,
                discount: 0,
                additionalCost: 0,
                warrantyDays: 90
            });

        const osId = osRes.body.data?.id;

        // Try to add payment - should fail due to no open period
        const paymentRes = await request(app)
            .post(`${API_URL}/service-orders/${osId}/payment`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                amount: 5000,
                method: 'CASH',
                installments: 1
            });

        console.log(`Payment response: ${paymentRes.status}`, paymentRes.body);

        // Without open period, should get 400 or similar error
        // This is expected behavior - the business rule requires an open period
        expect([400, 404]).toContain(paymentRes.status);

        // Cleanup
        await db.serviceOrder.delete({ where: { id: osId } }).catch(() => {});
        await db.client.delete({ where: { id: clientId } }).catch(() => {});
    });
});

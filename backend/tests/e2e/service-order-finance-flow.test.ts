import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/database.js';

/**
 * E2E Test: Service Order → Finance Flow
 *
 * This test validates the complete flow:
 * 1. Create Service Order with items
 * 2. Update status to COMPLETED/DELIVERED
 * 3. Verify Financial Transaction was created
 * 4. Verify Commission was calculated
 *
 * CRITICAL: This test protects against split refactoring bugs.
 * If after extracting ServiceOrderUpdateService or finance.service.ts split,
 * this flow breaks, this test will catch it.
 */

// Helper para gerar Token Real
const generateToken = (role: string = 'ADMIN') => {
    return jwt.sign(
        {
            sub: 'test-user-id',
            role,
            storeId: 'test-store-id',
            jti: 'test-jti'
        },
        env.JWT_SECRET,
        { expiresIn: '1h' }
    );
};

describe('Service Order → Finance E2E Flow', () => {
    const storeId = 'test-store-finance-id';
    const userId = 'test-user-finance-id';
    const technicianId = 'test-technician-id';
    let clientId: string;
    let productId: string;
    let serviceOrderId: string;
    let authToken: string;

    beforeEach(async () => {
        // Reset mocks
        vi.clearAllMocks();

        // Ensure user exists
        const existingUser = await prisma.user.findUnique({
            where: { id: userId, storeId }
        });
        if (!existingUser) {
            await prisma.user.create({
                data: {
                    id: userId,
                    storeId,
                    name: 'Finance Test User',
                    email: 'finance-test@example.com',
                    passwordHash: 'hash',
                    role: 'ADMIN'
                }
            });
        }

        // Ensure technician exists (needed for commission)
        const existingTech = await prisma.user.findUnique({
            where: { id: technicianId, storeId }
        });
        if (!existingTech) {
            await prisma.user.create({
                data: {
                    id: technicianId,
                    storeId,
                    name: 'Test Technician',
                    email: 'tech@example.com',
                    passwordHash: 'hash',
                    role: 'TECHNICIAN'
                }
            });
        }

        // Create client
        const client = await prisma.client.create({
            data: { storeId, name: 'Finance Test Client' }
        });
        clientId = client.id;

        // Create product with stock
        const product = await prisma.product.create({
            data: {
                storeId,
                name: 'Test Part',
                salePrice: 50000, // R$ 500,00
                costPrice: 25000,
                stock: 10,
                category: 'Parts'
            }
        });
        productId = product.id;

        // Generate auth token
        authToken = generateToken('ADMIN');
    });

    it('CRITICAL: Creating and completing OS should generate financial transaction', async () => {
        // Step 1: Create Service Order via API
        const createResponse = await request(app)
            .post('/api/service-orders')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                clientId,
                technicianId,
                priority: 'NORMAL',
                reportedIssue: 'Screen broken',
                laborCost: 10000, // R$ 100,00
                partsCost: 0,
                discount: 0,
                additionalCost: 0,
                warrantyDays: 90,
                serviceItems: [
                    {
                        name: 'Screen Replacement',
                        price: 50000,
                        costPrice: 25000,
                        productId,
                        quantity: 1
                    }
                ]
            });

        expect(createResponse.status).toBe(201);
        serviceOrderId = createResponse.body.data?.id;

        // Step 2: Complete the OS (DELIVERED status triggers financial logic)
        const completeResponse = await request(app)
            .patch(`/api/service-orders/${serviceOrderId}/status`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                status: 'DELIVERED',
                notes: 'Test completion'
            });

        expect(completeResponse.status).toBe(200);

        // Step 3: Verify financial transaction was created
        const transactions = await prisma.financialTransaction.findMany({
            where: {
                storeId,
                referenceId: serviceOrderId,
                type: 'SALE'
            }
        });

        expect(transactions.length).toBeGreaterThan(0);

        // The transaction should have the OS total (parts + labor - discount + additional)
        const transaction = transactions[0];
        const expectedTotal = 50000 + 10000; // parts + labor = 60000
        expect(transaction.amount).toBe(expectedTotal);
    });

    it('CRITICAL: Completing OS should calculate technician commission', async () => {
        // Step 1: Create Service Order
        const createResponse = await request(app)
            .post('/api/service-orders')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                clientId,
                technicianId,
                priority: 'NORMAL',
                reportedIssue: 'Screen broken',
                laborCost: 10000,
                partsCost: 0,
                discount: 0,
                additionalCost: 0,
                warrantyDays: 90,
                serviceItems: [
                    {
                        name: 'Screen Replacement',
                        price: 50000,
                        costPrice: 25000,
                        productId,
                        quantity: 1
                    }
                ]
            });

        expect(createResponse.status).toBe(201);
        serviceOrderId = createResponse.body.data?.id;

        // Step 2: Complete the OS
        await request(app)
            .patch(`/api/service-orders/${serviceOrderId}/status`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                status: 'DELIVERED',
                notes: 'Test completion'
            });

        // Step 3: Verify commission was calculated for technician
        const commissions = await prisma.commission.findMany({
            where: {
                storeId,
                professionalId: technicianId,
                referenceId: serviceOrderId
            }
        });

        expect(commissions.length).toBeGreaterThan(0);

        // Commission should be calculated based on labor cost (typical: 10%)
        const commission = commissions[0];
        expect(commission.amount).toBeGreaterThan(0);
    });

    it('CRITICAL: Cancelling OS should NOT generate financial transaction', async () => {
        // Step 1: Create Service Order
        const createResponse = await request(app)
            .post('/api/service-orders')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                clientId,
                technicianId,
                priority: 'NORMAL',
                reportedIssue: 'Screen broken',
                laborCost: 10000,
                partsCost: 0,
                discount: 0,
                additionalCost: 0,
                warrantyDays: 90,
                serviceItems: [
                    {
                        name: 'Screen Replacement',
                        price: 50000,
                        costPrice: 25000,
                        productId,
                        quantity: 1
                    }
                ]
            });

        expect(createResponse.status).toBe(201);
        serviceOrderId = createResponse.body.data?.id;

        // Step 2: Cancel the OS
        const cancelResponse = await request(app)
            .patch(`/api/service-orders/${serviceOrderId}/status`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                status: 'CANCELLED',
                notes: 'Customer refused'
            });

        expect(cancelResponse.status).toBe(200);

        // Step 3: Verify NO financial transaction was created
        const transactions = await prisma.financialTransaction.findMany({
            where: {
                storeId,
                referenceId: serviceOrderId
            }
        });

        expect(transactions.length).toBe(0);
    });

    it('CRITICAL: Multi-item OS should calculate correct financial totals', async () => {
        // Create second product
        const product2 = await prisma.product.create({
            data: {
                storeId,
                name: 'Battery',
                salePrice: 30000, // R$ 300,00
                costPrice: 15000,
                stock: 10,
                category: 'Parts'
            }
        });

        // Step 1: Create OS with multiple items
        const createResponse = await request(app)
            .post('/api/service-orders')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                clientId,
                technicianId,
                priority: 'HIGH',
                reportedIssue: 'Multiple issues',
                laborCost: 15000, // R$ 150,00
                partsCost: 0,
                discount: 5000, // R$ 50,00 discount
                additionalCost: 2000, // R$ 20,00 additional
                warrantyDays: 90,
                serviceItems: [
                    {
                        name: 'Screen Replacement',
                        price: 50000,
                        costPrice: 25000,
                        productId,
                        quantity: 1
                    },
                    {
                        name: 'Battery Replacement',
                        price: 30000,
                        costPrice: 15000,
                        productId: product2.id,
                        quantity: 1
                    }
                ]
            });

        expect(createResponse.status).toBe(201);
        serviceOrderId = createResponse.body.data?.id;

        // Step 2: Complete the OS
        await request(app)
            .patch(`/api/service-orders/${serviceOrderId}/status`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
                status: 'DELIVERED',
                notes: 'All repairs done'
            });

        // Step 3: Verify transaction has correct total
        // Expected: (50000 + 30000) + 15000 - 5000 + 2000 = 92000
        const transactions = await prisma.financialTransaction.findMany({
            where: {
                storeId,
                referenceId: serviceOrderId,
                type: 'SALE'
            }
        });

        expect(transactions.length).toBe(1);
        const expectedTotal = 50000 + 30000 + 15000 - 5000 + 2000; // 92000
        expect(transactions[0].amount).toBe(expectedTotal);
    });
});

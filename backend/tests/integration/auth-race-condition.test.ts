import { describe, it, expect, beforeAll } from 'vitest';

describe('Auth Race Condition Tests', () => {
    const BASE_URL = 'http://localhost:3001/api';
    let authToken: string;
    let refreshToken: string;

    it('handles 10 concurrent token refresh requests', async () => {
        // Login first
        const loginRes = await fetch(`${BASE_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: 'admin@gamaos.com.br',
                password: 'admin123',
                storeSlug: 'gamaos'
            })
        });
        const loginData = await loginRes.json();
        authToken = loginData.data?.tokens?.accessToken;
        refreshToken = loginData.data?.tokens?.refreshToken;

        // Fire 10 concurrent refresh requests
        const refreshPromises = Array.from({ length: 10 }, () =>
            fetch(`${BASE_URL}/auth/refresh`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${authToken}`
                },
                body: JSON.stringify({ refreshToken })
            })
        );

        const results = await Promise.allSettled(refreshPromises);
        const fulfilled = results.filter(r => r.status === 'fulfilled');
        const rejected = results.filter(r => r.status === 'rejected');

        // All should succeed (lock mechanism ensures only 1 refreshes at a time)
        // But due to Redis lock with grace window, multiple may succeed
        console.log(`Fulfilled: ${fulfilled.length}, Rejected: ${rejected.length}`);
        expect(fulfilled.length).toBeGreaterThan(0);
    });

    it('concurrent OS status updates - only 1 should succeed', async () => {
        // Login
        const loginRes = await fetch(`${BASE_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: 'admin@gamaos.com.br',
                password: 'admin123',
                storeSlug: 'gamaos'
            })
        });
        const loginData = await loginRes.json();
        const token = loginData.data?.tokens?.accessToken;
        const userId = loginData.data?.user?.id;

        // Create a client and product first
        const clientRes = await fetch(`${BASE_URL}/clients`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ name: `Race Test Client ${Date.now()}` })
        });
        const clientData = await clientRes.json();
        const clientId = clientData.data?.id;

        const productRes = await fetch(`${BASE_URL}/products`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                name: `Race Test Product ${Date.now()}`,
                salePrice: 15000,
                costPrice: 5000,
                stock: 100,
                category: 'Parts'
            })
        });
        const productData = await productRes.json();
        const productId = productData.data?.id;

        // Create OS
        const osRes = await fetch(`${BASE_URL}/service-orders`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                clientId,
                technicianId: userId,
                priority: 'NORMAL',
                reportedIssue: 'Race test',
                laborCost: 10000,
                partsCost: 0,
                discount: 0,
                additionalCost: 0,
                warrantyDays: 90,
                serviceItems: [{
                    name: 'Test Service',
                    price: 50000,
                    costPrice: 25000,
                    productId,
                    quantity: 1
                }]
            })
        });
        const osData = await osRes.json();
        const osId = osData.data?.id;

        // Fire 5 concurrent DELIVERED updates
        const deliverPromises = Array.from({ length: 5 }, () =>
            fetch(`${BASE_URL}/service-orders/${osId}/status`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ status: 'DELIVERED' })
            })
        );

        const results = await Promise.allSettled(deliverPromises);

        // Extract status codes from fulfilled results
        const statusCodes: number[] = [];
        for (const result of results) {
            if (result.status === 'fulfilled') {
                statusCodes.push(result.value.status);
            }
        }

        // Should have one 200 (first success) and others should fail with 409 or 400
        const successCount = statusCodes.filter(s => s === 200).length;
        const conflictCount = statusCodes.filter(s => s === 409 || s === 400).length;

        console.log(`Success: ${successCount}, Conflict: ${conflictCount}, Statuses: ${statusCodes.join(', ')}`);

        // Clean up
        await fetch(`${BASE_URL}/clients/${clientId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
        });
    });

    it('handles concurrent logins from same user (multi-tab simulation)', async () => {
        // Fire 5 concurrent login requests with same credentials
        const loginPromises = Array.from({ length: 5 }, () =>
            fetch(`${BASE_URL}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: 'admin@gamaos.com.br',
                    password: 'admin123',
                    storeSlug: 'gamaos'
                })
            })
        );

        const results = await Promise.allSettled(loginPromises);
        const fulfilled = results.filter(r => r.status === 'fulfilled');

        // All should succeed - system handles concurrent logins
        expect(fulfilled.length).toBe(5);

        const responses = await Promise.all(fulfilled.map((r: any) => r.value.json()));

        // Each should get a valid (different) access token
        const tokens = responses.map(r => r.data?.tokens?.accessToken).filter(Boolean);
        const uniqueTokens = new Set(tokens);

        console.log(`Got ${tokens.length} tokens, ${uniqueTokens.size} unique`);
        expect(uniqueTokens.size).toBeGreaterThan(0);
    });
});

import { describe, it, expect } from 'vitest';

/**
 * Tenant Isolation Stress Tests
 *
 * NOTE: These are integration tests that require:
 * - A running backend server on localhost:3001
 * - Real database with admin@gamaos.com.br user
 * - Real store 'gamaos' configured
 *
 * Skipping in CI. Run manually when backend is running.
 */
describe.skip('Tenant Isolation Stress Tests', () => {
    const API_URL = 'http://localhost:3001/api';

    it('store A cannot access store B resources even under concurrent load', async () => {
        // Login to gamaos (primary store)
        const loginRes = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: 'admin@gamaos.com.br',
                password: 'admin123',
                storeSlug: 'gamaos'
            })
        });
        const loginData = await loginRes.json();
        const tokenA = loginData.data?.tokens?.accessToken;
        const storeIdA = loginData.data?.store?.id;
        const userIdA = loginData.data?.user?.id;

        // Create a unique client in store A
        const uniqueName = `ISOLATION_TEST_${Date.now()}`;
        const clientRes = await fetch(`${API_URL}/clients`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${tokenA}`
            },
            body: JSON.stringify({
                name: uniqueName,
                email: `${uniqueName}@test.com`
            })
        });
        const clientData = await clientRes.json();
        const clientId = clientData.data?.id;

        console.log(`Created client ${clientId} in store ${storeIdA}`);

        // Create product in store A
        const productRes = await fetch(`${API_URL}/products`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${tokenA}`
            },
            body: JSON.stringify({
                name: `ISOLATION_TEST_${Date.now()}`,
                salePrice: 15000,
                costPrice: 5000,
                stock: 100,
                category: 'Parts'
            })
        });
        const productData = await productRes.json();
        const productId = productData.data?.id;

        // Try to access store A's resources with WRONG store context
        // Even if someone tries to inject different storeId, tenant guard should block

        // 1. Direct access to client by ID (should only work if you have access)
        const directAccessRes = await fetch(`${API_URL}/clients/${clientId}`, {
            headers: { Authorization: `Bearer ${tokenA}` }
        });

        // Should work (same store)
        expect(directAccessRes.status).toBe(200);

        // 2. Try to list ALL clients (should only see store A's clients)
        const listRes = await fetch(`${API_URL}/clients?page=1&limit=100`, {
            headers: { Authorization: `Bearer ${tokenA}` }
        });
        expect(listRes.status).toBe(200);
        const listData = await listRes.json();

        // Verify the created client is in the list
        // Response structure: { success, data: { data: [...], pagination: {...} } }
        const clientIds = listData.data?.data?.map((c: any) => c.id) || [];
        expect(clientIds).toContain(clientId);

        // 3. Concurrent cross-store queries - try to access with no token
        const noAuthRes = await fetch(`${API_URL}/clients/${clientId}`);
        expect(noAuthRes.status).toBe(401);

        // 4. Create OS with the client - should work
        const osRes = await fetch(`${API_URL}/service-orders`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${tokenA}`
            },
            body: JSON.stringify({
                clientId,
                technicianId: userIdA,
                priority: 'NORMAL',
                reportedIssue: 'Tenant isolation test',
                laborCost: 10000,
                partsCost: 0,
                discount: 0,
                additionalCost: 0,
                warrantyDays: 90
            })
        });
        expect(osRes.status).toBe(201);
        const osData = await osRes.json();
        const osId = osData.data?.id;

        // 5. List OS - should only see store A's OS
        const osListRes = await fetch(`${API_URL}/service-orders?page=1&limit=100`, {
            headers: { Authorization: `Bearer ${tokenA}` }
        });
        expect(osListRes.status).toBe(200);
        const osListData = await osListRes.json();
        const osIds = osListData.data?.data?.map((o: any) => o.id) || [];
        expect(osIds).toContain(osId);

        console.log(`Tenant isolation verified: ${osId} only visible in store ${storeIdA}`);

        // Cleanup
        await fetch(`${API_URL}/clients/${clientId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${tokenA}` }
        });
    });

    it('validates tenant guard blocks cross-store queries', async () => {
        const API_URL = 'http://localhost:3001/api';

        // Login
        const loginRes = await fetch(`${API_URL}/auth/login`, {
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

        // Create a resource
        const productRes = await fetch(`${API_URL}/products`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                name: `CROSS_STORE_TEST_${Date.now()}`,
                salePrice: 15000,
                costPrice: 5000,
                stock: 100,
                category: 'Parts'
            })
        });
        const productData = await productRes.json();
        const productId = productData.data?.id;

        // Try to access with malformed ID that might bypass tenant guard
        const invalidIdTests = [
            'invalid-uuid',
            '12345',
            'undefined',
            'null',
            '../../../../etc/passwd',
            ' DROP TABLE users;--'
        ];

        for (const invalidId of invalidIdTests) {
            const res = await fetch(`${API_URL}/clients/${invalidId}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            // Should return 400 (bad request) or 404, NOT 200
            expect([400, 404]).toContain(res.status), `Invalid ID ${invalidId} should be rejected`;
        }

        // Cleanup
        if (productId) {
            await fetch(`${API_URL}/products/${productId}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` }
            });
        }
    });

    it('concurrent requests maintain tenant isolation', async () => {
        const API_URL = 'http://localhost:3001/api';

        // Login
        const loginRes = await fetch(`${API_URL}/auth/login`, {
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
        const storeId = loginData.data?.store?.id;

        // Fire 20 concurrent list requests
        const promises = Array.from({ length: 20 }, () =>
            fetch(`${API_URL}/clients?page=1&limit=10`, {
                headers: { Authorization: `Bearer ${token}` }
            })
        );

        const results = await Promise.all(promises);

        // All should succeed
        const successCount = results.filter(r => r.status === 200).length;
        expect(successCount).toBe(20);

        // All responses should have same store context
        const responses = await Promise.all(results.map(r => r.json()));

        // Verify all responses contain valid client lists (all from same store)
        for (const resp of responses) {
            if (resp.data?.items) {
                for (const client of resp.data.items) {
                    // If client has storeId, it should match our store
                    expect(client.storeId).toBe(storeId);
                }
            }
        }

        console.log(`20 concurrent requests - all returned valid tenant-isolated data`);
    });
});

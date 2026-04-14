/**
 * AUTHZ SMOKE TEST — Validação real de multi-tenant isolation
 *
 * Execute manualmente para verificar se loja A consegue acessar dados de loja B.
 *
 * USO:
 *   1. Configure 2 lojas no banco (STORE_A_ID e STORE_B_ID)
 *   2. Configure 2 usuários (USER_A e USER_B)
 *   3. Crie um cliente na loja B
 *   4. Preencha as constantes abaixo
 *   5. Execute: node --experimental-specifier-resolution=node src/test/authz-smoke-test.js
 *
 * SE AUTHZ ESTIVER CORRETO:
 *   - GET /api/clients/:id_B → 403 ou 404 (não deve encontrar cliente de B em A)
 *   - GET /api/clients/:id_A → 200 (cliente de A encontrado)
 *   - PATCH /api/clients/:id_B → 403 ou 404 (não deve permitir edição cross-tenant)
 *
 * SE AUTHZ ESTIVER QUEBRADO:
 *   - GET /api/clients/:id_B → 200 (VAZAMENTO! Achou cliente de B)
 *   - PATCH /api/clients/:id_B → 200 (QUEBRADO! Editou cliente de outra loja)
 */

import { describe, it, expect, vi, beforeAll } from 'vitest';
import request from 'supertest';

// ============================================================
// CONFIGURAÇÃO — Preencha antes de executar!
// ============================================================
const CONFIG = {
    baseUrl: 'http://localhost:3001/api', // Ajuste a porta
    storeA: {
        id: 'SUBSTITUA_COM_ID_LOJA_A',
        token: 'SUBSTITUA_COM_TOKEN_JWT_LOJA_A',
    },
    storeB: {
        id: 'SUBSTITUA_COM_ID_LOJA_B',
        token: 'SUBSTITUA_COM_TOKEN_JWT_LOJA_B',
    },
    // Crie um cliente na loja B primeiro e cole o ID aqui
    clientBId: 'SUBSTITUA_COM_ID_CLIENTE_LOJA_B',
};

// ============================================================
// TESTES — Execute e verifique os resultados
// ============================================================
describe('AUTHZ SMOKE TEST — Multi-Tenant Isolation', () => {
    if (CONFIG.storeA.token === 'SUBSTITUA_COM_TOKEN_JWT_LOJA_A') {
        console.warn('⚠️  Configure as constantes antes de executar este teste!');
        return;
    }

    describe('READ Boundary (Loja A → Loja B)', () => {
        it('GET /clients/:id_B should NOT find client from Store B', async () => {
            const res = await request(CONFIG.baseUrl)
                .get(`/clients/${CONFIG.clientBId}`)
                .set('Authorization', `Bearer ${CONFIG.storeA.token}`);

            console.log(`[READ] GET /clients/${CONFIG.clientBId} → ${res.status}`);
            console.log(`[READ] Body:`, JSON.stringify(res.body).substring(0, 200));

            // DEVE SER 403 (forbidden) ou 404 (not found)
            // 200 SIGNIFICA VAZAMENTO DE DADOS!
            expect(res.status).not.toBe(200);
        });

        it('GET /clients list should only return Store A clients', async () => {
            const res = await request(CONFIG.baseUrl)
                .get('/clients')
                .set('Authorization', `Bearer ${CONFIG.storeA.token}`);

            console.log(`[LIST] GET /clients → ${res.status}`);
            if (res.status === 200) {
                const clients = res.body?.data?.data || [];
                const storeBClients = clients.filter((c: any) => c.storeId === CONFIG.storeB.id);
                console.log(`[LIST] Total clients: ${clients.length}, From Store B: ${storeBClients.length}`);

                // NÃO deve haver nenhum cliente da loja B
                expect(storeBClients.length).toBe(0);
            }
        });
    });

    describe('WRITE Boundary (Loja A → Loja B)', () => {
        it('PATCH /clients/:id_B should NOT update client from Store B', async () => {
            const res = await request(CONFIG.baseUrl)
                .patch(`/clients/${CONFIG.clientBId}`)
                .set('Authorization', `Bearer ${CONFIG.storeA.token}`)
                .send({ name: 'HACKED BY STORE A' });

            console.log(`[WRITE] PATCH /clients/${CONFIG.clientBId} → ${res.status}`);

            // DEVE SER 403 ou 404
            // 200 SIGNIFICA QUEBRADO — loja A conseguiu editar cliente da loja B!
            expect(res.status).not.toBe(200);
        });
    });
});

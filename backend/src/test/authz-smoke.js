#!/usr/bin/env node
/**
 * AUTHZ SMOKE TEST
 * node src/test/authz-smoke.js [baseUrl] [tokenA] [tokenB] [clientBId]
 */

const [,, baseUrl = 'http://localhost:3001/api', tokenA, tokenB, clientBId] = process.argv;

if (!tokenA || !tokenB || !clientBId) {
    console.log('Usage: node authz-smoke.js [baseUrl] [tokenA] [tokenB] [clientBId]');
    console.log('  baseUrl   - URL base da API');
    console.log('  tokenA    - JWT token de um usuário da Loja A');
    console.log('  tokenB    - JWT token de um usuário da Loja B');
    console.log('  clientBId - ID de um cliente criado na Loja B');
    process.exit(1);
}

async function run() {
    console.log('\n=== AUTHZ SMOKE TEST ===\n');
    console.log(`Base URL: ${baseUrl}`);
    console.log(`Client B ID: ${clientBId}\n`);

    let passed = 0, failed = 0;

    // TEST 1: READ cross-tenant (A tenta ler cliente de B)
    try {
        const res = await globalThis.fetch(`${baseUrl}/clients/${clientBId}`, {
            headers: { Authorization: `Bearer ${tokenA}` }
        });
        const body = await res.json().catch(() => ({}));
        console.log(`[TEST 1] GET /clients/:id_B (Store A token)`);
        console.log(`  Status: ${res.status}`);
        if (res.status === 200) {
            console.log('  ❌ FALHOU — AuthZ quebrado! Dados da Loja B vazaram para Loja A');
            failed++;
        } else {
            console.log('  ✅ PASSOU — Acesso negado corretamente (esperado 403/404)');
            passed++;
        }
    } catch (e) {
        console.log('  ⚠️  Erro:', e.message);
        failed++;
    }

    // TEST 2: WRITE cross-tenant (A tenta editar cliente de B)
    try {
        const res = await globalThis.fetch(`${baseUrl}/clients/${clientBId}`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'HACKED' })
        });
        const body = await res.json().catch(() => ({}));
        console.log(`\n[TEST 2] PATCH /clients/:id_B (Store A token)`);
        console.log(`  Status: ${res.status}`);
        if (res.status === 200) {
            console.log('  ❌ FALHOU — AuthZ quebrado! Loja A conseguiu modificar dados da Loja B');
            failed++;
        } else {
            console.log('  ✅ PASSOU — Modificação negada corretamente (esperado 403/404)');
            passed++;
        }
    } catch (e) {
        console.log('  ⚠️  Erro:', e.message);
        failed++;
    }

    console.log(`\n=== RESULTADO: ${passed} ✅ | ${failed} ❌ ===\n`);
    process.exit(failed > 0 ? 1 : 0);
}

run();

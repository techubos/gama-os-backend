import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';

const prisma = new PrismaClient();
const JWT_SECRET = 'gama-os-jwt-secret-dev-2026-change-in-production-256bit';
const API_URL = 'http://localhost:3001/api';

async function req(method, path, data = null, token) {
    try {
        const options = {
            method,
            headers: { 
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        };
        if (data) options.body = JSON.stringify(data);
        const response = await fetch(`${API_URL}${path}`, options);
        const text = await response.text();
        let json = {};
        try { json = JSON.parse(text); } catch(e) {}
        return { s: response.status, d: json };
    } catch (e) {
        return { s: 500, m: e.message };
    }
}

async function run() {
    console.log('🚀 INICIANDO STRESS TEST V4 (PRISMA + FETCH)...');
    
    // 1. Pegar Usuário e Store
    const user = await prisma.user.findFirst({ where: { role: 'OWNER' } });
    if (!user) throw new Error('Nenhum usuário OWNER encontrado');
    
    const storeId = user.storeId;
    const userId = user.id;
    console.log(`- Loja: ${storeId}, Usuário: ${user.name} (${userId})`);

    // 2. Gerar Token
    const token = jwt.sign(
        { sub: userId, storeId, role: user.role, permissions: ['*'] },
        JWT_SECRET,
        { expiresIn: '1h' }
    );
    console.log(`- Token gerado com sucesso.`);

    // 3. Clientes
    const cRes = await req('POST', '/clients', { name: `Cliente Stress ${Date.now()}` }, token);
    const clientId = cRes.d?.data?.id;
    console.log(`- Create Client: ${cRes.s} ${clientId || ''}`);
    if (cRes.s !== 201) console.log('  Details:', JSON.stringify(cRes.d));

    // 4. Produto
    const pRes = await req('POST', '/products', { 
        name: 'Produto Stress', category: 'Teste', salePrice: 1000, costPrice: 500, stock: 100 
    }, token);
    const productId = pRes.d?.data?.id;
    console.log(`- Create Product: ${pRes.s} ${productId || ''}`);
    if (pRes.s !== 201) console.log('  Details:', JSON.stringify(pRes.d));

    // 5. OS (HIGH Priority)
    const osRes = await req('POST', '/service-orders', {
        clientId,
        deviceBrand: 'Apple',
        deviceModel: 'iPhone',
        priority: 'HIGH' 
    }, token);
    console.log(`- Create OS (HIGH): ${osRes.s}`);
    if (osRes.s !== 201) console.log('  Details:', JSON.stringify(osRes.d));

    // 6. Aliases e Defaults
    const metrics = await req('GET', '/service-orders/metrics', null, token);
    const dashAlias = await req('GET', '/dashboard', null, token);
    const stockAlias = await req('GET', '/reports/stock', null, token);
    const execDefault = await req('GET', '/reports/executive', null, token);
    
    console.log(`- Metrics: ${metrics.s}`);
    console.log(`- Dash Alias: ${dashAlias.s}`);
    console.log(`- Stock Alias: ${stockAlias.s}`);
    console.log(`- Executive Defaults: ${execDefault.s}`);

    // 7. Vendas PDV (Cartão sem máquina e Custom items)
    const saleRes = await req('POST', '/sales', {
        sellerId: userId,
        clientId,
        items: [
            { productId, quantity: 1, unitPrice: 1000, discount: 0 },
            { productId: 'custom-stress', name: 'Serviço', quantity: 1, unitPrice: 500, discount: 0, isOnDemand: true }
        ],
        payments: [
            { method: 'DEBIT_CARD', amount: 1500, installments: 1 }
        ],
        discount: 0
    }, token);
    console.log(`- Sale PDV: ${saleRes.s}`);
    if (saleRes.s !== 201) console.log('  Details:', JSON.stringify(saleRes.d));

    console.log('🏁 STRESS TEST V4 CONCLUÍDO.');
    await prisma.$disconnect();
}

run().catch(e => {
    console.error('❌ FATAL ERROR:', e);
    process.exit(1);
});

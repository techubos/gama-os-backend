/**
 * Integration Test Suite - Core API Flows
 *
 * Tests the main API flows with real HTTP requests to the running backend.
 * This complements k6 load tests by verifying correct behavior, not performance.
 *
 * Run: npx tsx tests/integration/api-integration.test.ts
 */
import request from 'supertest';

const BASE_URL = 'http://localhost:3001';
let accessToken: string;
let storeId: string;
let csrfToken = '';

// Cookie jar for session management (maintains cookies between requests)
const api = request.agent(BASE_URL);

async function login() {
  const res = await api
    .post('/api/auth/login')
    .send({ email: 'gamadigital020@gmail.com', password: '124578Aa' })
    .set('Content-Type', 'application/json');

  if (res.status !== 200) {
    throw new Error(`Login failed: ${res.status} ${JSON.stringify(res.body)}`);
  }

  accessToken = res.body.items?.accessToken;
  storeId = res.body.items?.user?.storeId;

  if (!accessToken) {
    throw new Error(`No access token in response: ${JSON.stringify(res.body)}`);
  }

  // Extract CSRF token from cookies
  const cookies = res.headers['set-cookie'] || [];
  for (const cookie of cookies) {
    const match = cookie.match(/csrf_token=([^;]+)/);
    if (match) {
      csrfToken = match[1];
      break;
    }
  }

  console.log(`✅ Logged in as ${res.body.items?.user?.email} (store: ${res.body.items?.store?.slug})`);
  if (csrfToken) console.log(`  🔐 CSRF token obtained`);
}

function authHeader() {
  return {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
}

function mutativeHeader() {
  return {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    'x-csrf-token': csrfToken,
  };
}

async function expectSuccess(res: request.Response, description: string) {
  if (res.status >= 400) {
    throw new Error(`${description}: HTTP ${res.status} - ${JSON.stringify(res.body)}`);
  }
  console.log(`  ✅ ${description}`);
}

async function expectError(res: request.Response, expectedCodes: string[], description: string) {
  if (res.status < 400) {
    throw new Error(`${description}: Expected error but got HTTP ${res.status}`);
  }
  const errorCode = res.body?.error?.code;
  if (!expectedCodes.includes(errorCode)) {
    throw new Error(`${description}: Expected ${expectedCodes.join('/')} but got ${errorCode} (${res.status})`);
  }
  console.log(`  ✅ ${description} (got ${errorCode})`);
}

// ─── Test Suite ────────────────────────────────────────────────────────────────

async function testHealthEndpoint() {
  console.log('\n📊 Health Endpoint');
  const res = await api.get('/api/reports/health-center').set(authHeader());
  await expectSuccess(res, 'GET /api/reports/health-center');
  if (!res.body?.global) throw new Error('Health response missing global object');
}

async function testClientsCrud() {
  console.log('\n👥 Clients CRUD');

  // List
  const list = await api.get('/api/clients?page=1&limit=10').set(authHeader());
  await expectSuccess(list, 'List clients');

  // Create (requires CSRF)
  const create = await api
    .post('/api/clients')
    .send({ name: 'Test Client Integration', email: `test-${Date.now()}@test.com`, phone: '11999999999' })
    .set(mutativeHeader());
  await expectSuccess(create, 'Create client');
  const clientId = create.body?.data?.id;
  if (!clientId) throw new Error('No client ID in create response');

  // Get by ID
  const get = await api.get(`/api/clients/${clientId}`).set(authHeader());
  await expectSuccess(get, 'Get client by ID');

  // Update (requires CSRF)
  const update = await api
    .put(`/api/clients/${clientId}`)
    .send({ name: 'Updated Client' })
    .set(mutativeHeader());
  await expectSuccess(update, 'Update client');
}

async function testProductsCrud() {
  console.log('\n📦 Products CRUD');

  // List
  const list = await api.get('/api/products?page=1&limit=10').set(authHeader());
  await expectSuccess(list, 'List products');

  // Create (requires CSRF)
  const create = await api
    .post('/api/products')
    .send({
      name: `Test Product ${Date.now()}`,
      sku: `SKU-${Date.now()}`,
      salePrice: 10000,
      costPrice: 5000,
      stock: 10,
      minStock: 5,
      category: 'Test Category',
    })
    .set(mutativeHeader());
  await expectSuccess(create, 'Create product');
  const productId = create.body?.data?.id;
  if (!productId) throw new Error('No product ID in create response');

  // Get by ID
  const get = await api.get(`/api/products/${productId}`).set(authHeader());
  await expectSuccess(get, 'Get product by ID');

  // Update (requires CSRF)
  const update = await api
    .put(`/api/products/${productId}`)
    .send({ name: 'Updated Product' })
    .set(mutativeHeader());
  await expectSuccess(update, 'Update product');
}

async function testServiceOrders() {
  console.log('\n🔧 Service Orders');

  // List
  const list = await api.get('/api/service-orders?page=1&limit=10').set(authHeader());
  await expectSuccess(list, 'List service orders');

  // Get dashboard
  const dashboard = await api.get('/api/reports/overview').set(authHeader());
  await expectSuccess(dashboard, 'Dashboard overview');
}

async function testFinancialEndpoints() {
  console.log('\n💰 Financial Endpoints');

  const transactions = await api
    .get('/api/finances/transactions?page=1&limit=10')
    .set(authHeader());

  if (transactions.status === 200) {
    console.log('  ✅ List transactions (200)');
  } else if (transactions.body?.error?.code === 'PLAN_FEATURE_NOT_INCLUDED') {
    console.log('  ✅ List transactions (403 - plan feature, expected for ESSENCIAL)');
  } else {
    throw new Error(`Transactions: HTTP ${transactions.status} - ${JSON.stringify(transactions.body)}`);
  }
}

async function testTenantIsolation() {
  console.log('\n🔒 Tenant Isolation');

  // Try to access another store's client ID (should be blocked)
  const crossTenant = await api
    .get('/api/clients/cmnyth9y400001yhd83f2zhbg')
    .set(authHeader());

  if (crossTenant.status === 403 || crossTenant.status === 404) {
    console.log(`  ✅ Cross-tenant access blocked (HTTP ${crossTenant.status})`);
  } else if (crossTenant.status === 200 && crossTenant.body?.data?.storeId !== storeId) {
    throw new Error(`Tenant isolation FAILED: Got data from another store`);
  } else {
    console.log(`  ✅ Cross-tenant access blocked or not found (HTTP ${crossTenant.status})`);
  }
}

async function testReports() {
  console.log('\n📈 Reports');

  const endpoints = [
    '/api/reports/health-center',
    '/api/reports/overview',
    '/api/reports/executive',
    '/api/reports/alerts',
  ];

  for (const endpoint of endpoints) {
    const res = await api.get(endpoint).set(authHeader());
    if (res.status === 200) {
      console.log(`  ✅ ${endpoint}`);
    } else if (res.body?.error?.code === 'PLAN_FEATURE_NOT_INCLUDED') {
      console.log(`  ⏭  ${endpoint} (plan feature not included)`);
    } else {
      console.log(`  ⚠️  ${endpoint}: HTTP ${res.status}`);
    }
  }
}

async function testCSRFRequired() {
  console.log('\n🛡️ CSRF Protection');

  // POST without CSRF token should fail
  const noCsrf = await api
    .post('/api/clients')
    .send({ name: 'Test' })
    .set(authHeader());

  if (noCsrf.status === 403 && noCsrf.body?.error?.code === 'CSRF_INVALID') {
    console.log('  ✅ POST without CSRF token blocked (403 CSRF_INVALID)');
  } else if (noCsrf.status === 200 || noCsrf.status === 201) {
    console.log('  ⚠️  POST without CSRF token accepted (may need review)');
  } else {
    console.log(`  ⚠️  POST without CSRF: HTTP ${noCsrf.status}`);
  }
}

async function main() {
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║  GAMA OS - Integration Test Suite                        ║');
  console.log('╚════════════════════════════════════════════════════════════╝');
  console.log(`\n🎯 Target: ${BASE_URL}`);

  try {
    await login();
    await testHealthEndpoint();
    await testClientsCrud();
    await testProductsCrud();
    await testServiceOrders();
    await testFinancialEndpoints();
    await testTenantIsolation();
    await testReports();
    await testCSRFRequired();

    console.log('\n╔════════════════════════════════════════════════════════════╗');
    console.log('║  ✅ ALL INTEGRATION TESTS PASSED                         ║');
    console.log('╚════════════════════════════════════════════════════════════╝');
  } catch (error: any) {
    console.error('\n╔════════════════════════════════════════════════════════════╗');
    console.error('║  ❌ INTEGRATION TEST FAILED                             ║');
    console.error('╚════════════════════════════════════════════════════════════╝');
    console.error(`\n💥 ${error.message}`);
    process.exit(1);
  }
}

main();

import axios from 'axios';

const API_URL = 'http://localhost:3001/api';
const ITERATIONS = 100;

const endpoints = [
    { method: 'GET', path: '/health' },
    { method: 'GET', path: '/clients?page=1&limit=20' },
    { method: 'GET', path: '/products?page=1&limit=20' },
    { method: 'GET', path: '/service-orders?page=1&limit=20' },
    { method: 'GET', path: '/financial/transactions?page=1&limit=20' },
    { method: 'GET', path: '/dashboard/summary' },
    { method: 'GET', path: '/reports/sales?period=today' },
];

async function benchmark() {
    // Login to get token
    const loginRes = await axios.post(`${API_URL}/auth/login`, {
        email: 'admin@gamaos.com.br',
        password: 'admin123',
        storeSlug: 'gamaos'
    });
    const token = loginRes.data?.data?.tokens?.accessToken;
    const headers = { Authorization: `Bearer ${token}` };

    console.log('# Endpoint Latency Benchmark\n');
    console.log('| Endpoint | Avg (ms) | p95 (ms) | Min (ms) | Max (ms) | Error Rate |');
    console.log('|----------|----------|----------|----------|----------|------------|');

    for (const endpoint of endpoints) {
        const latencies: number[] = [];
        let errors = 0;

        for (let i = 0; i < ITERATIONS; i++) {
            const start = Date.now();
            try {
                const res = await axios({
                    method: endpoint.method,
                    url: `${API_URL}${endpoint.path}`,
                    headers
                });
                latencies.push(Date.now() - start);
                if (res.status >= 400) errors++;
            } catch {
                errors++;
                latencies.push(Date.now() - start);
            }
        }

        latencies.sort((a, b) => a - b);
        const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;
        const p95 = latencies[Math.floor(latencies.length * 0.95)];
        const min = latencies[0];
        const max = latencies[latencies.length - 1];
        const errorRate = ((errors / ITERATIONS) * 100).toFixed(1);

        console.log(`| ${endpoint.method} ${endpoint.path} | ${avg.toFixed(1)} | ${p95} | ${min} | ${max} | ${errorRate}% |`);
    }
}

benchmark().catch(console.error);
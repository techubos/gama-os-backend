import axios from 'axios';
import { logger } from '../config/logger.js';

const BASE_URL = 'http://localhost:3001/api/system';
// Nota: Em um ambiente real, precisaríamos de um token válido para testar rotas protegidas.
// Para esta validação, vamos assumir que o servidor está rodando e podemos tentar chamadas.

async function validateSystemBrain() {
    console.log('🚀 Starting System Brain Validation...');

    try {
        // 1. Testar endpoint de saúde (requer token, então esperamos 401 se não logado, mas valida a existência da rota)
        console.log('\n--- Checking /health endpoint ---');
        try {
            const healthRes = await axios.get(`${BASE_URL}/health`);
            console.log('✅ Health response:', JSON.stringify(healthRes.data, null, 2));
        } catch (error: any) {
            if (error.response?.status === 401) {
                console.log('✅ /health endpoint exists (returned 401 Unauthorized as expected)');
            } else {
                console.error('❌ /health endpoint failed:', error.message);
            }
        }

        // 2. Testar endpoint de métricas
        console.log('\n--- Checking /metrics endpoint ---');
        try {
            const metricsRes = await axios.get(`${BASE_URL}/metrics`);
            console.log('✅ Metrics response:', JSON.stringify(metricsRes.data, null, 2));
        } catch (error: any) {
            if (error.response?.status === 401) {
                console.log('✅ /metrics endpoint exists (returned 401 Unauthorized as expected)');
            } else {
                console.error('❌ /metrics endpoint failed:', error.message);
            }
        }

        console.log('\n✨ Validation process completed.');
    } catch (error: any) {
        console.error('❌ Validation script crashed:', error.message);
    }
}

validateSystemBrain();

import axios from 'axios';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export class ApiHealthService {
    // Use PUBLIC_API_URL for distributed deployments, fallback to localhost for single-instance
    private static baseUrl = process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 3001}`;

    static async check(): Promise<{ status: 'ok' | 'warning' | 'error'; results: any }> {
        const endpoints = [
            { path: '/api/auth/me', name: 'Auth Me' },
            { path: '/api/products', name: 'Products' },
            { path: '/api/clients', name: 'Clients' },
            { path: '/api/finances/dashboard', name: 'Finance Dashboard' },
            { path: '/api/warranties', name: 'Warranties' }
            // { path: '/api/pdv_v2/test', name: 'PDV V2 Test' }
        ];

        const results: any = {};
        let status: 'ok' | 'warning' | 'error' = 'ok';

        // Nota: Para testes de saúde de endpoints protegidos sem token real, 
        // esperamos 401 ou 200. Se retornar 500, é erro.
        for (const endpoint of endpoints) {
            try {
                const start = Date.now();
                const response = await axios.get(`${this.baseUrl}${endpoint.path}`, {
                    timeout: 5000,
                    validateStatus: (s: number) => s < 500 // 401/403 are OK for health connectivity check
                });
                const duration = Date.now() - start;

                results[endpoint.name] = {
                    path: endpoint.path,
                    statusCode: response.status,
                    latency: `${duration}ms`,
                    status: response.status >= 400 && response.status !== 401 && response.status !== 403 ? 'warning' : 'ok'
                };
            } catch (error: any) {
                results[endpoint.name] = {
                    path: endpoint.path,
                    error: error.message,
                    status: 'error'
                };
                status = 'error';
                logger.error(`>>> API HEALTH: Endpoint ${endpoint.name} failed`, { error: error.message });
            }
        }

        return {
            status,
            results
        };
    }
}

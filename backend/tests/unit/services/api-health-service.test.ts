/**
 * Unit tests for ApiHealthService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('axios');
vi.mock('../../../src/config/env.js', () => ({
    env: {
        PORT: '3001',
    },
}));

vi.mock('../../../src/config/logger.js', () => ({
    logger: {
        error: vi.fn(),
        info: vi.fn(),
    },
}));

import axios from 'axios';
import { ApiHealthService } from '../../../src/system/api-health.service.js';

describe('ApiHealthService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('check', () => {
        it('should return ok status when all endpoints respond', async () => {
            vi.mocked(axios.get).mockResolvedValue({ status: 200 });

            const result = await ApiHealthService.check();

            expect(result.status).toBe('ok');
            expect(result.results).toHaveProperty('Auth Me');
            expect(result.results).toHaveProperty('Products');
            expect(result.results).toHaveProperty('Clients');
            expect(result.results).toHaveProperty('Finance Dashboard');
            expect(result.results).toHaveProperty('Warranties');
        });

        it('should return error status when endpoint throws', async () => {
            vi.mocked(axios.get)
                .mockRejectedValueOnce(new Error('Connection refused'))
                .mockResolvedValue({ status: 200 });

            const result = await ApiHealthService.check();

            expect(result.status).toBe('error');
            expect(result.results['Auth Me'].error).toBe('Connection refused');
            expect(result.results['Auth Me'].status).toBe('error');
        });

        it('should handle 401 as ok for protected endpoints', async () => {
            vi.mocked(axios.get).mockResolvedValue({ status: 401 });

            const result = await ApiHealthService.check();

            expect(result.status).toBe('ok');
            expect(result.results['Auth Me'].statusCode).toBe(401);
            expect(result.results['Auth Me'].status).toBe('ok');
        });

        it('should handle 403 as ok for forbidden endpoints', async () => {
            vi.mocked(axios.get).mockResolvedValue({ status: 403 });

            const result = await ApiHealthService.check();

            expect(result.status).toBe('ok');
            expect(result.results['Products'].statusCode).toBe(403);
            expect(result.results['Products'].status).toBe('ok');
        });

        it('should return warning for 4xx errors except 401/403', async () => {
            vi.mocked(axios.get).mockResolvedValue({ status: 404 });

            const result = await ApiHealthService.check();

            expect(result.results['Clients'].statusCode).toBe(404);
            expect(result.results['Clients'].status).toBe('warning');
        });

        it('should include latency in results', async () => {
            vi.mocked(axios.get).mockResolvedValue({ status: 200 });

            const result = await ApiHealthService.check();

            expect(result.results['Products'].latency).toBeDefined();
        });

        it('should check all endpoints', async () => {
            vi.mocked(axios.get).mockResolvedValue({ status: 200 });

            await ApiHealthService.check();

            expect(vi.mocked(axios.get)).toHaveBeenCalledTimes(5);
        });
    });
});

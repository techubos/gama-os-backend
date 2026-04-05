/**
 * Unit tests for TenantUtils
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { TenantUtils } from '../../../src/utils/tenant.utils.js';

describe('TenantUtils', () => {
    describe('tenantWhere', () => {
        it('should add storeId to empty where clause', () => {
            const result = TenantUtils.tenantWhere('store-1', {});

            expect(result).toEqual({ storeId: 'store-1' });
        });

        it('should merge storeId with custom where clause', () => {
            const result = TenantUtils.tenantWhere('store-1', { status: 'ACTIVE' });

            expect(result).toEqual({ storeId: 'store-1', status: 'ACTIVE' });
        });

        it('should remove malicious storeId from custom where', () => {
            const result = TenantUtils.tenantWhere('store-1', {
                storeId: 'malicious-store',
                status: 'ACTIVE',
            });

            expect(result.storeId).toBe('store-1');
            expect(result.status).toBe('ACTIVE');
            expect(result).not.toHaveProperty('malicious-store');
        });

        it('should remove tenantId from custom where', () => {
            const result = TenantUtils.tenantWhere('store-1', {
                tenantId: 'malicious-tenant',
                name: 'Test',
            });

            expect(result.storeId).toBe('store-1');
            expect(result.tenantId).toBeUndefined();
            expect(result.name).toBe('Test');
        });

        it('should preserve other properties', () => {
            const result = TenantUtils.tenantWhere('store-1', {
                brand: 'Apple',
                model: 'iPhone',
                status: 'ACTIVE',
            });

            expect(result.storeId).toBe('store-1');
            expect(result.brand).toBe('Apple');
            expect(result.model).toBe('iPhone');
            expect(result.status).toBe('ACTIVE');
        });

        it('should handle undefined customWhere', () => {
            const result = TenantUtils.tenantWhere('store-1');

            expect(result).toEqual({ storeId: 'store-1' });
        });
    });

    describe('validateSafeFields', () => {
        it('should not throw for data without forbidden fields', () => {
            expect(() => {
                TenantUtils.validateSafeFields({ name: 'Test', email: 'test@example.com' });
            }).not.toThrow();
        });

        it('should throw when data contains storeId', () => {
            expect(() => {
                TenantUtils.validateSafeFields({ storeId: 'malicious', name: 'Test' });
            }).toThrow('storeId');
        });

        it('should throw when data contains tenantId', () => {
            expect(() => {
                TenantUtils.validateSafeFields({ tenantId: 'malicious', name: 'Test' });
            }).toThrow('tenantId');
        });

        it('should throw when data contains userId', () => {
            expect(() => {
                TenantUtils.validateSafeFields({ userId: 'malicious', name: 'Test' });
            }).toThrow('userId');
        });

        it('should throw when data contains role', () => {
            expect(() => {
                TenantUtils.validateSafeFields({ role: 'ADMIN', name: 'Test' });
            }).toThrow('role');
        });

        it('should throw with multiple forbidden fields', () => {
            expect(() => {
                TenantUtils.validateSafeFields({ storeId: 'malicious', tenantId: 'also-malicious', name: 'Test' });
            }).toThrow('storeId, tenantId');
        });

        it('should allow custom forbidden fields list', () => {
            expect(() => {
                TenantUtils.validateSafeFields({ customField: 'value' }, ['customField']);
            }).toThrow('customField');
        });

        it('should not throw for empty data', () => {
            expect(() => {
                TenantUtils.validateSafeFields({});
            }).not.toThrow();
        });
    });
});

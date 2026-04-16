/**
 * Unit tests for StoreService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    store: {
        findUnique: vi.fn(),
        update: vi.fn(),
    },
    cardMachine: {
        findMany: vi.fn(),
    },
    $transaction: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/cache/store-cache.service.js', () => ({
    StoreCacheService: {
        get: vi.fn(),
        set: vi.fn(),
        invalidate: vi.fn(),
    },
}));

import { StoreService } from '../../../src/modules/stores/store.service.js';

describe('StoreService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getSettings', () => {
        it('should return cached settings if available', async () => {
            const cachedSettings = { theme: 'dark', notifications: true };
            const { StoreCacheService } = await import('../../../src/cache/store-cache.service.js');
            StoreCacheService.get.mockResolvedValue(cachedSettings);

            const result = await StoreService.getSettings('store-1');

            expect(result).toEqual(cachedSettings);
            expect(mockPrisma.store.findUnique).not.toHaveBeenCalled();
        });

        it('should fetch from database when cache is empty', async () => {
            const { StoreCacheService } = await import('../../../src/cache/store-cache.service.js');
            StoreCacheService.get.mockResolvedValue(null);
            mockPrisma.store.findUnique.mockResolvedValue({
                settings: { theme: 'light', notifications: false }
            });

            const result = await StoreService.getSettings('store-1');

            expect(result).toEqual({ theme: 'light', notifications: false });
            expect(mockPrisma.store.findUnique).toHaveBeenCalled();
        });

        it('should return empty object when store has no settings', async () => {
            const { StoreCacheService } = await import('../../../src/cache/store-cache.service.js');
            StoreCacheService.get.mockResolvedValue(null);
            mockPrisma.store.findUnique.mockResolvedValue({ settings: null });

            const result = await StoreService.getSettings('store-1');

            expect(result).toEqual({});
        });

        it('should throw NotFoundError when store not found', async () => {
            const { StoreCacheService } = await import('../../../src/cache/store-cache.service.js');
            StoreCacheService.get.mockResolvedValue(null);
            mockPrisma.store.findUnique.mockResolvedValue(null);

            await expect(StoreService.getSettings('nonexistent'))
                .rejects.toThrow('Loja não encontrada');
        });

        it('should cache settings after fetching from database', async () => {
            const { StoreCacheService } = await import('../../../src/cache/store-cache.service.js');
            StoreCacheService.get.mockResolvedValue(null);
            mockPrisma.store.findUnique.mockResolvedValue({
                settings: { theme: 'dark' }
            });

            await StoreService.getSettings('store-1');

            expect(StoreCacheService.set).toHaveBeenCalledWith('store-1', 'settings', { theme: 'dark' });
        });
    });

    describe('updateSettings', () => {
        it('should update settings and invalidate cache', async () => {
            const { StoreCacheService } = await import('../../../src/cache/store-cache.service.js');
            mockPrisma.store.findUnique.mockResolvedValue({
                settings: { theme: 'light' }
            });
            mockPrisma.store.update.mockResolvedValue({
                id: 'store-1',
                settings: { theme: 'dark' }
            });

            const result = await StoreService.updateSettings('store-1', { theme: 'dark' });

            expect(mockPrisma.store.update).toHaveBeenCalledWith({
                where: { id: 'store-1' },
                data: { settings: { theme: 'dark' } }
            });
            expect(StoreCacheService.invalidate).toHaveBeenCalledWith('store-1', 'settings');
        });

        it('should merge with existing settings', async () => {
            mockPrisma.store.findUnique.mockResolvedValue({
                settings: { theme: 'light', oldSetting: true }
            });
            mockPrisma.store.update.mockResolvedValue({
                id: 'store-1',
                settings: { theme: 'dark', oldSetting: true }
            });

            await StoreService.updateSettings('store-1', { theme: 'dark' });

            expect(mockPrisma.store.update).toHaveBeenCalledWith({
                where: { id: 'store-1' },
                data: { settings: { theme: 'dark', oldSetting: true } }
            });
        });

        it('should throw NotFoundError when store not found', async () => {
            mockPrisma.store.findUnique.mockResolvedValue(null);

            await expect(StoreService.updateSettings('nonexistent', { theme: 'dark' }))
                .rejects.toThrow('Loja não encontrada');
        });
    });

    describe('getLegalTerms', () => {
        it('should return custom legal terms from settings', async () => {
            const { StoreCacheService } = await import('../../../src/cache/store-cache.service.js');
            StoreCacheService.get.mockResolvedValue({
                os_terms: 'Custom OS terms',
                warranty_terms: 'Custom warranty terms',
                sale_terms: 'Custom sale terms'
            });

            const result = await StoreService.getLegalTerms('store-1');

            expect(result.os_terms).toBe('Custom OS terms');
            expect(result.warranty_terms).toBe('Custom warranty terms');
            expect(result.sale_terms).toBe('Custom sale terms');
        });

        it('should return default legal terms when not in settings', async () => {
            const { StoreCacheService } = await import('../../../src/cache/store-cache.service.js');
            StoreCacheService.get.mockResolvedValue({});

            const result = await StoreService.getLegalTerms('store-1');

            expect(result.os_terms).toContain('O cliente declara');
            expect(result.warranty_terms).toContain('Garantia de 90 dias');
            expect(result.sale_terms).toContain('Guarde este comprovante');
        });
    });

    describe('getPaymentMethods', () => {
        it('should return base methods and card machines', async () => {
            mockPrisma.cardMachine.findMany.mockResolvedValue([
                {
                    id: 'machine-1',
                    name: 'Machine 1',
                    debitFee: 1.5,
                    credit1xFee: 2.5,
                    installmentFees: { '1': 2.5, '3': 3.0 },
                    fixedFee: 0.50,
                    hasAutoAdvance: true,
                    advanceFee: 2.0
                }
            ]);

            const result = await StoreService.getPaymentMethods('store-1');

            expect(result.baseMethods).toHaveLength(4);
            expect(result.baseMethods.find(m => m.key === 'CASH')).toBeDefined();
            expect(result.baseMethods.find(m => m.key === 'PIX')).toBeDefined();
            expect(result.cardMethods).toHaveLength(2);
            expect(result.machines).toHaveLength(1);
            expect(result.machines[0].debitFee).toBe(1.5);
        });

        it('should return empty machines when none configured', async () => {
            mockPrisma.cardMachine.findMany.mockResolvedValue([]);

            const result = await StoreService.getPaymentMethods('store-1');

            expect(result.machines).toHaveLength(0);
            expect(result.cardMethods).toHaveLength(2);
        });

        it('should convert Decimal fields to Numbers', async () => {
            mockPrisma.cardMachine.findMany.mockResolvedValue([
                {
                    id: 'machine-1',
                    name: 'Machine 1',
                    debitFee: '1.5',
                    credit1xFee: '2.5',
                    installmentFees: {},
                    fixedFee: '0.50',
                    hasAutoAdvance: false,
                    advanceFee: '2.0'
                }
            ]);

            const result = await StoreService.getPaymentMethods('store-1');

            expect(typeof result.machines[0].debitFee).toBe('number');
            expect(typeof result.machines[0].credit1xFee).toBe('number');
        });
    });
});

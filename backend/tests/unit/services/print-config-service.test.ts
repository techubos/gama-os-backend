/**
 * Unit tests for PrintConfigService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    printConfig: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        upsert: vi.fn(),
        updateMany: vi.fn(),
    },
    store: {
        findUnique: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { PrintConfigService } from '../../../src/modules/print/print-config.service.js';

describe('PrintConfigService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('upsertConfig', () => {
        it('should create new config when it does not exist', async () => {
            const mockConfig = {
                id: 'config-1',
                storeId: 'store-1',
                docType: 'os_entrada',
                name: 'OS Entry',
                model: 'classic',
            };
            mockPrisma.printConfig.upsert.mockResolvedValue(mockConfig);

            const result = await PrintConfigService.upsertConfig('store-1', {
                docType: 'os_entrada',
                name: 'OS Entry',
                model: 'classic',
            });

            expect(result).toEqual(mockConfig);
            expect(mockPrisma.printConfig.upsert).toHaveBeenCalledWith({
                where: {
                    storeId_docType: { storeId: 'store-1', docType: 'os_entrada' }
                },
                update: expect.objectContaining({
                    name: 'OS Entry',
                    model: 'classic',
                }),
                create: expect.objectContaining({
                    storeId: 'store-1',
                    docType: 'os_entrada',
                    name: 'OS Entry',
                    model: 'classic',
                })
            });
        });

        it('should update existing config', async () => {
            const mockConfig = {
                id: 'config-1',
                storeId: 'store-1',
                docType: 'os_entrada',
                name: 'Updated Name',
            };
            mockPrisma.printConfig.upsert.mockResolvedValue(mockConfig);

            const result = await PrintConfigService.upsertConfig('store-1', {
                docType: 'os_entrada',
                name: 'Updated Name',
            });

            expect(result.name).toBe('Updated Name');
        });
    });

    describe('getConfig', () => {
        it('should return config when found', async () => {
            const mockConfig = {
                id: 'config-1',
                storeId: 'store-1',
                docType: 'os_entrada',
                name: 'OS Entry',
                model: 'modern',
                format: 'A4',
                showQRCode: true,
                includeTerms: true,
                terms: null,
                logoUrl: 'http://example.com/logo.png',
                whatsapp: '11999999999',
                instagram: null,
                email: null,
                address: null,
                cnpj: null,
                createdAt: new Date(),
                updatedAt: new Date(),
            };
            mockPrisma.printConfig.findUnique.mockResolvedValue(mockConfig);

            const result = await PrintConfigService.getConfig('store-1', 'os_entrada');

            expect(result).toEqual(mockConfig);
            expect(mockPrisma.printConfig.findUnique).toHaveBeenCalledWith({
                where: {
                    storeId_docType: { storeId: 'store-1', docType: 'os_entrada' }
                }
            });
        });

        it('should fallback to another config from same store when not found', async () => {
            mockPrisma.printConfig.findUnique.mockResolvedValue(null);
            mockPrisma.printConfig.findFirst.mockResolvedValue({
                name: 'Store Name',
                logoUrl: 'http://example.com/logo.png',
                whatsapp: '11999999999',
                instagram: '@store',
                email: 'store@example.com',
                address: 'Main Street 123',
                cnpj: '12345678900000',
            });

            const result = await PrintConfigService.getConfig('store-1', 'os_entrada');

            expect(result.docType).toBe('os_entrada');
            expect(result.name).toBe('Store Name');
            expect(result.model).toBe('classic');
        });

        it('should fallback to store info when no configs exist', async () => {
            mockPrisma.printConfig.findUnique.mockResolvedValue(null);
            mockPrisma.printConfig.findFirst.mockResolvedValue(null);
            mockPrisma.store.findUnique.mockResolvedValue({
                name: 'Store From DB',
                cnpj: '98765432100000',
                phone: '11888888888',
                address: { street: 'Main', number: '456', neighborhood: 'Downtown', city: 'Sao Paulo', state: 'SP' },
            });

            const result = await PrintConfigService.getConfig('store-1', 'os_entrada');

            expect(result.name).toBe('Store From DB');
            expect(result.cnpj).toBe('98765432100000');
            expect(result.whatsapp).toBe('11888888888');
        });

        it('should return default config with correct structure', async () => {
            mockPrisma.printConfig.findUnique.mockResolvedValue(null);
            mockPrisma.printConfig.findFirst.mockResolvedValue(null);
            mockPrisma.store.findUnique.mockResolvedValue(null);

            const result = await PrintConfigService.getConfig('store-1', 'os_entrada');

            expect(result.id).toBe('default-os_entrada');
            expect(result.docType).toBe('os_entrada');
            expect(result.model).toBe('classic');
            expect(result.format).toBe('A4');
            expect(result.showQRCode).toBe(true);
            expect(result.includeTerms).toBe(true);
        });

        it('should format store address correctly', async () => {
            mockPrisma.printConfig.findUnique.mockResolvedValue(null);
            mockPrisma.printConfig.findFirst.mockResolvedValue(null);
            mockPrisma.store.findUnique.mockResolvedValue({
                name: 'Store',
                cnpj: '123',
                phone: '119999',
                address: { street: 'Av Paulista', number: '1000', neighborhood: 'Bela Vista', city: 'Sao Paulo', state: 'SP' },
            });

            const result = await PrintConfigService.getConfig('store-1', 'os_entrada');

            expect(result.address).toBe('Av Paulista, 1000 - Bela Vista, Sao Paulo/SP');
        });
    });

    describe('getAllConfigs', () => {
        it('should return all configs for store', async () => {
            const mockConfigs = [
                { id: 'config-1', storeId: 'store-1', docType: 'os_entrada', name: 'OS Entry' },
                { id: 'config-2', storeId: 'store-1', docType: 'venda_pdv', name: 'PDV Sale' },
            ];
            mockPrisma.printConfig.findMany.mockResolvedValue(mockConfigs);
            // For missing essential types, it will call getConfig which will return defaults
            mockPrisma.printConfig.findUnique.mockResolvedValue(null);
            mockPrisma.printConfig.findFirst.mockResolvedValue(null);
            mockPrisma.store.findUnique.mockResolvedValue(null);

            const result = await PrintConfigService.getAllConfigs('store-1');

            expect(result.length).toBeGreaterThanOrEqual(2);
            expect(mockPrisma.printConfig.findMany).toHaveBeenCalledWith({
                where: { storeId: 'store-1' },
                take: 100,
            });
        });
    });

    describe('updateGlobalInfo', () => {
        it('should update all configs for store', async () => {
            mockPrisma.printConfig.updateMany.mockResolvedValue({ count: 5 });

            const result = await PrintConfigService.updateGlobalInfo('store-1', {
                name: 'New Store Name',
                whatsapp: '11999999999',
            });

            expect(mockPrisma.printConfig.updateMany).toHaveBeenCalledWith({
                where: { storeId: 'store-1' },
                data: {
                    name: 'New Store Name',
                    whatsapp: '11999999999',
                }
            });
        });

        it('should strip docType from global data', async () => {
            mockPrisma.printConfig.updateMany.mockResolvedValue({ count: 0 });

            await PrintConfigService.updateGlobalInfo('store-1', {
                docType: 'should_be_stripped',
                name: 'Valid Name',
            });

            expect(mockPrisma.printConfig.updateMany).toHaveBeenCalledWith({
                where: { storeId: 'store-1' },
                data: { name: 'Valid Name' }
            });
        });
    });
});

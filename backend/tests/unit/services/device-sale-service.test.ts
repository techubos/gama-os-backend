/**
 * Unit tests for DeviceSaleService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    deviceUnit: {
        findFirst: vi.fn(),
        update: vi.fn(),
    },
    product: {
        create: vi.fn(),
        findFirst: vi.fn(),
    },
    deviceTradeIn: {
        findFirst: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/modules/sales/sale.service.js', () => ({
    SaleService: {
        create: vi.fn().mockResolvedValue({ id: 'sale-1', number: 123 }),
    },
}));

import { DeviceSaleService } from '../../../src/modules/device-sales/device-sale.service.js';

describe('DeviceSaleService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('create', () => {
        it('should throw NotFoundError when device not found', async () => {
            mockPrisma.deviceUnit.findFirst.mockResolvedValue(null);

            await expect(DeviceSaleService.create('store-1', 'user-1', {
                deviceUnitId: 'nonexistent',
            })).rejects.toThrow('Aparelho');
        });

        it('should throw error when device not available', async () => {
            mockPrisma.deviceUnit.findFirst.mockResolvedValue({
                id: 'du-1',
                status: 'SOLD',
            });

            await expect(DeviceSaleService.create('store-1', 'user-1', {
                deviceUnitId: 'du-1',
            })).rejects.toThrow('Aparelho não está disponível para venda');
        });

        it('should throw error when sale price is invalid', async () => {
            mockPrisma.deviceUnit.findFirst.mockResolvedValue({
                id: 'du-1',
                status: 'AVAILABLE',
                salePrice: 0,
            });

            await expect(DeviceSaleService.create('store-1', 'user-1', {
                deviceUnitId: 'du-1',
            })).rejects.toThrow('Preço de venda inválido');
        });

        it('should create sale with custom price when provided', async () => {
            const { SaleService } = await import('../../../src/modules/sales/sale.service.js');

            const mockDevice = {
                id: 'du-1',
                status: 'AVAILABLE',
                salePrice: 10000,
                productId: 'prod-1',
                brand: 'Apple',
                model: 'iPhone',
                storage: '128GB',
                color: 'Black',
            };

            mockPrisma.deviceUnit.findFirst.mockResolvedValue(mockDevice);
            mockPrisma.deviceUnit.update.mockResolvedValue({});
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(null);

            await DeviceSaleService.create('store-1', 'user-1', {
                deviceUnitId: 'du-1',
                salePrice: 15000,
                clientId: 'client-1',
                payments: [],
            });

            expect(SaleService.create).toHaveBeenCalledWith(
                'store-1',
                expect.objectContaining({
                    sellerId: 'user-1',
                    items: expect.arrayContaining([
                        expect.objectContaining({
                            productId: 'prod-1',
                            unitPrice: 15000,
                        }),
                    ]),
                })
            );
        });

        it('should create product when device has no productId', async () => {
            const mockDevice = {
                id: 'du-1',
                status: 'AVAILABLE',
                salePrice: 10000,
                productId: null,
                brand: 'Samsung',
                model: 'Galaxy S21',
                storage: '256GB',
                color: 'White',
                costPrice: 5000,
                photos: [],
            };

            mockPrisma.deviceUnit.findFirst.mockResolvedValue(mockDevice);
            mockPrisma.product.create.mockResolvedValue({ id: 'new-prod-1' });
            mockPrisma.deviceUnit.update.mockResolvedValue({});
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(null);

            await DeviceSaleService.create('store-1', 'user-1', {
                deviceUnitId: 'du-1',
                clientId: 'client-1',
                payments: [],
            });

            expect(mockPrisma.product.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    storeId: 'store-1',
                    brand: 'Samsung',
                    name: 'Aparelho Samsung Galaxy S21 256GB White',
                    category: 'Aparelhos',
                }),
            });
        });

        it('should reserve device before creating sale', async () => {
            const mockDevice = {
                id: 'du-1',
                status: 'AVAILABLE',
                salePrice: 10000,
                productId: 'prod-1',
                brand: 'Apple',
                model: 'iPhone',
            };

            mockPrisma.deviceUnit.findFirst.mockResolvedValue(mockDevice);
            mockPrisma.deviceUnit.update.mockResolvedValue({});
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(null);

            await DeviceSaleService.create('store-1', 'user-1', {
                deviceUnitId: 'du-1',
                clientId: 'client-1',
                payments: [],
            });

            // First update is RESERVED
            expect(mockPrisma.deviceUnit.update).toHaveBeenCalledWith({
                where: { id: 'du-1' },
                data: { status: 'RESERVED' },
            });
        });

        it('should mark device as SOLD after sale completes', async () => {
            const mockDevice = {
                id: 'du-1',
                status: 'AVAILABLE',
                salePrice: 10000,
                productId: 'prod-1',
                brand: 'Apple',
                model: 'iPhone',
            };

            mockPrisma.deviceUnit.findFirst.mockResolvedValue(mockDevice);
            mockPrisma.deviceUnit.update.mockResolvedValue({});
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(null);

            await DeviceSaleService.create('store-1', 'user-1', {
                deviceUnitId: 'du-1',
                clientId: 'client-1',
                payments: [],
            });

            // Second update is SOLD
            expect(mockPrisma.deviceUnit.update).toHaveBeenCalledWith({
                where: { id: 'du-1' },
                data: expect.objectContaining({
                    status: 'SOLD',
                    soldAt: expect.any(Date),
                }),
            });
        });

        it('should rollback device to AVAILABLE on sale failure', async () => {
            const { SaleService } = await import('../../../src/modules/sales/sale.service.js');
            SaleService.create.mockRejectedValueOnce(new Error('Sale failed'));

            const mockDevice = {
                id: 'du-1',
                status: 'AVAILABLE',
                salePrice: 10000,
                productId: 'prod-1',
                brand: 'Apple',
                model: 'iPhone',
            };

            mockPrisma.deviceUnit.findFirst.mockResolvedValue(mockDevice);
            mockPrisma.deviceUnit.update.mockResolvedValue({});

            await expect(DeviceSaleService.create('store-1', 'user-1', {
                deviceUnitId: 'du-1',
                clientId: 'client-1',
                payments: [],
            })).rejects.toThrow('Sale failed');

            // Should rollback to AVAILABLE
            expect(mockPrisma.deviceUnit.update).toHaveBeenCalledWith({
                where: { id: 'du-1' },
                data: { status: 'AVAILABLE' },
            });
        });

        it('should include trade-in data when provided', async () => {
            const { SaleService } = await import('../../../src/modules/sales/sale.service.js');

            const mockDevice = {
                id: 'du-1',
                status: 'AVAILABLE',
                salePrice: 10000,
                productId: 'prod-1',
                brand: 'Apple',
                model: 'iPhone',
            };

            mockPrisma.deviceUnit.findFirst.mockResolvedValue(mockDevice);
            mockPrisma.deviceUnit.update.mockResolvedValue({});
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue({ id: 'trade-1' });

            await DeviceSaleService.create('store-1', 'user-1', {
                deviceUnitId: 'du-1',
                clientId: 'client-1',
                payments: [],
                tradeIn: {
                    deviceBrand: 'Samsung',
                    deviceModel: 'Galaxy S20',
                    deviceImei: '123456789',
                    value: 2000,
                },
            });

            expect(SaleService.create).toHaveBeenCalledWith(
                'store-1',
                expect.objectContaining({
                    tradeIn: expect.objectContaining({
                        deviceBrand: 'Samsung',
                        deviceModel: 'Galaxy S20',
                        value: 2000,
                    }),
                })
            );
        });

        it('should return sale and tradeInId', async () => {
            const mockDevice = {
                id: 'du-1',
                status: 'AVAILABLE',
                salePrice: 10000,
                productId: 'prod-1',
                brand: 'Apple',
                model: 'iPhone',
            };

            mockPrisma.deviceUnit.findFirst.mockResolvedValue(mockDevice);
            mockPrisma.deviceUnit.update.mockResolvedValue({});
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue({ id: 'trade-1' });

            const result = await DeviceSaleService.create('store-1', 'user-1', {
                deviceUnitId: 'du-1',
                clientId: 'client-1',
                payments: [],
                tradeIn: {
                    deviceBrand: 'Samsung',
                    deviceModel: 'Galaxy S20',
                    deviceImei: '123456789',
                    value: 2000,
                },
            });

            expect(result.sale).toBeDefined();
            expect(result.tradeInId).toBe('trade-1');
        });
    });
});

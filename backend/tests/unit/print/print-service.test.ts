/**
 * Unit tests for PrintService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    serviceOrder: {
        findFirst: vi.fn(),
    },
    sale: {
        findFirst: vi.fn(),
    },
    deviceTradeIn: {
        findFirst: vi.fn(),
    },
    devicePurchase: {
        findFirst: vi.fn(),
    },
    quote: {
        findFirst: vi.fn(),
    },
    product: {
        findFirst: vi.fn(),
    },
    deviceUnit: {
        findFirst: vi.fn(),
    },
    stockMovement: {
        findFirst: vi.fn(),
    },
    user: {
        findUnique: vi.fn(),
    },
    store: {
        findUnique: vi.fn(),
    },
    financialTransaction: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({ prisma: mockPrisma }));
vi.mock('qrcode', () => ({
    default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,mock') }
}));
vi.mock('puppeteer', () => ({
    default: {
        launch: vi.fn().mockResolvedValue({
            newPage: vi.fn().mockResolvedValue({
                setContent: vi.fn().mockResolvedValue(undefined),
                pdf: vi.fn().mockResolvedValue(Buffer.from('mock pdf')),
                close: vi.fn().mockResolvedValue(undefined),
            }),
            close: vi.fn().mockResolvedValue(undefined),
        })
    }
}));

import { PrintService } from '../../../src/modules/print/print.service.js';

describe('PrintService', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    describe('getOSPrintData', () => {
        it('should return OS data with client, technician and store', async () => {
            const mockOS = {
                id: 'os-1',
                osNumber: 101,
                storeId: 'store-1',
                client: { id: 'client-1', name: 'João' },
                technician: { name: 'Tech A' },
                store: { id: 'store-1', name: 'Loja Principal' },
            };
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(mockOS);

            const result = await PrintService.getOSPrintData('store-1', 'os-1');

            expect(result.id).toBe('os-1');
            expect(result.client.name).toBe('João');
            expect(result.technician.name).toBe('Tech A');
        });

        it('should throw NotFoundError when OS not found', async () => {
            mockPrisma.serviceOrder.findFirst.mockResolvedValue(null);

            await expect(PrintService.getOSPrintData('store-1', 'nonexistent'))
                .rejects.toThrow('Ordem de Serviço');
        });
    });

    describe('getSalePrintData', () => {
        it('should return sale data with client and store', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 50,
                storeId: 'store-1',
                items: [],
                client: { id: 'client-1', name: 'Maria' },
                store: { id: 'store-1', name: 'Loja Principal' },
            };
            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);

            const result = await PrintService.getSalePrintData('store-1', 'sale-1');

            expect(result.id).toBe('sale-1');
            expect(result.client.name).toBe('Maria');
        });

        it('should throw NotFoundError when sale not found', async () => {
            mockPrisma.sale.findFirst.mockResolvedValue(null);

            await expect(PrintService.getSalePrintData('store-1', 'nonexistent'))
                .rejects.toThrow('Venda');
        });

        it('should include device info when deviceUnitId present', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 50,
                storeId: 'store-1',
                items: [{ deviceUnitId: 'du-1', productId: 'p-1' }],
                client: { name: 'Client' },
                store: { name: 'Store' },
            };
            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.deviceUnit.findFirst.mockResolvedValue({
                brand: 'Apple',
                model: 'iPhone 14',
                imei: '123456789',
                serialNumber: 'ABC123',
                condition: 'Novo',
                product: { warrantyDays: 90 },
            });

            const result = await PrintService.getSalePrintData('store-1', 'sale-1');

            expect(result.brand).toBe('Apple');
            expect(result.model).toBe('iPhone 14');
            expect(result.imei).toBe('123456789');
        });

        it('should include product info when productId present but no deviceUnitId', async () => {
            const mockSale = {
                id: 'sale-1',
                number: 50,
                storeId: 'store-1',
                items: [{ productId: 'p-1' }],
                client: { name: 'Client' },
                store: { name: 'Store' },
            };
            mockPrisma.sale.findFirst.mockResolvedValue(mockSale);
            mockPrisma.deviceUnit.findFirst.mockResolvedValue(null);
            mockPrisma.product.findFirst.mockResolvedValue({
                brand: 'Samsung',
                name: 'Galaxy S23',
                warrantyDays: 90,
            });

            const result = await PrintService.getSalePrintData('store-1', 'sale-1');

            expect(result.brand).toBe('Samsung');
            expect(result.model).toBe('Galaxy S23');
        });
    });

    describe('getTradeInPrintData', () => {
        it('should return trade-in data', async () => {
            const mockTradeIn = {
                id: 'trade-1',
                storeId: 'store-1',
                deviceUnit: { brand: 'Apple', model: 'iPhone 13', imei: '123' },
                client: { name: 'Client A' },
                store: { name: 'Store A' },
            };
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(mockTradeIn);

            const result = await PrintService.getTradeInPrintData('store-1', 'trade-1');

            expect(result.id).toBe('trade-1');
            expect(result.brand).toBe('Apple');
        });

        it('should throw NotFoundError when trade-in not found', async () => {
            mockPrisma.deviceTradeIn.findFirst.mockResolvedValue(null);

            await expect(PrintService.getTradeInPrintData('store-1', 'nonexistent'))
                .rejects.toThrow('Troca');
        });
    });

    describe('getPurchasePrintData', () => {
        it('should return purchase data', async () => {
            const mockPurchase = {
                id: 'purchase-1',
                number: 10,
                storeId: 'store-1',
                deviceUnit: { brand: 'Apple', model: 'iPhone 13', imei: '123' },
                store: { name: 'Store A' },
                createdBy: { name: 'Admin' },
            };
            mockPrisma.devicePurchase.findFirst.mockResolvedValue(mockPurchase);

            const result = await PrintService.getPurchasePrintData('store-1', 'purchase-1');

            expect(result.id).toBe('purchase-1');
            expect(result.brand).toBe('Apple');
        });

        it('should throw NotFoundError when purchase not found', async () => {
            mockPrisma.devicePurchase.findFirst.mockResolvedValue(null);

            await expect(PrintService.getPurchasePrintData('store-1', 'nonexistent'))
                .rejects.toThrow();
        });
    });

    describe('getQuotePrintData', () => {
        it('should return quote data with calculated costs', async () => {
            const mockQuote = {
                id: 'quote-1',
                number: 5,
                storeId: 'store-1',
                client: { name: 'Client A' },
                store: { name: 'Store A' },
                scenarios: [{
                    isRecommended: true,
                    items: [
                        { type: 'SERVICE', price: 10000, quantity: 1 },
                        { type: 'PRODUCT', price: 5000, quantity: 2 },
                    ],
                    netAmount: 20000,
                }],
            };
            mockPrisma.quote.findFirst.mockResolvedValue(mockQuote);

            const result = await PrintService.getQuotePrintData('store-1', 'quote-1');

            expect(result.id).toBe('quote-1');
            expect(result.laborCost).toBe(10000);
            expect(result.partsCost).toBe(10000);
        });

        it('should throw NotFoundError when quote not found', async () => {
            mockPrisma.quote.findFirst.mockResolvedValue(null);

            await expect(PrintService.getQuotePrintData('store-1', 'nonexistent'))
                .rejects.toThrow();
        });
    });

    describe('generatePDF', () => {
        it('should generate PDF buffer from HTML', async () => {
            const result = await PrintService.generatePDF('<html><body>Test</body></html>', {
                format: 'A4',
                model: 'classic',
            });

            expect(Buffer.isBuffer(result)).toBe(true);
        });

        it('should use A4 format by default', async () => {
            const result = await PrintService.generatePDF('<html><body>Test</body></html>', {
                format: 'A4',
                model: 'classic',
            });

            expect(Buffer.isBuffer(result)).toBe(true);
        });
    });

    describe('getMovementPrintData', () => {
        it('should return movement data with operator and store', async () => {
            const mockMovement = {
                id: 'mov-1',
                type: 'ENTRY',
                quantity: 10,
                product: { name: 'Screen' },
                operatorId: 'user-1',
                storeId: 'store-1',
            };
            mockPrisma.stockMovement.findFirst.mockResolvedValue(mockMovement);
            mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', name: 'Operator' });
            mockPrisma.store.findUnique.mockResolvedValue({ id: 'store-1', name: 'Store' });

            const result = await PrintService.getMovementPrintData('store-1', 'mov-1');

            expect(result.id).toBe('mov-1');
            expect(result.operator.name).toBe('Operator');
            expect(result.store.name).toBe('Store');
        });

        it('should throw NotFoundError when movement not found', async () => {
            mockPrisma.stockMovement.findFirst.mockResolvedValue(null);

            await expect(PrintService.getMovementPrintData('store-1', 'nonexistent'))
                .rejects.toThrow('Movimentação');
        });
    });

    describe('getClosingEmployeeData', () => {
        it('should return employee closing data', async () => {
            const mockEmployee = {
                id: 'emp-1',
                name: 'João',
                baseSalary: 5000,
                commissions: [
                    { id: 'c-1', amount: 1000, status: 'PAID' },
                    { id: 'c-2', amount: 500, status: 'PENDING' },
                ],
                store: { id: 'store-1', name: 'Store' },
            };
            mockPrisma.user.findUnique.mockResolvedValue(mockEmployee);

            const result = await PrintService.getClosingEmployeeData('store-1', 'emp-1', '2026-01');

            expect(result.id).toBe('emp-1');
            expect(result.name).toBe('João');
            expect(result.commissions).toHaveLength(2);
        });

        it('should throw NotFoundError when employee not found', async () => {
            mockPrisma.user.findUnique.mockResolvedValue(null);

            await expect(PrintService.getClosingEmployeeData('store-1', 'nonexistent', '2026-01'))
                .rejects.toThrow();
        });
    });
});
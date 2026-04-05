/**
 * Unit tests for ReportExportService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../src/modules/print/print.service.js', () => ({
    PrintService: {
        generatePDF: vi.fn(),
    },
}));

vi.mock('../../../src/modules/print/print-config.service.js', () => ({
    PrintConfigService: {
        getConfig: vi.fn(),
    },
}));

import { ReportExportService } from '../../../src/modules/reports_engine/services/report-export.service.js';
import { PrintService } from '../../../src/modules/print/print.service.js';
import { PrintConfigService } from '../../../src/modules/print/print-config.service.js';

describe('ReportExportService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('generateCSV', () => {
        it('should generate CSV with headers and data', () => {
            const data = [
                { name: 'John', age: 30 },
                { name: 'Jane', age: 25 },
            ];
            const headers = [
                { key: 'name', label: 'Name' },
                { key: 'age', label: 'Age' },
            ];

            const result = ReportExportService.generateCSV(data, headers);

            expect(result).toContain('"Name","Age"');
            expect(result).toContain('"John",30');
            expect(result).toContain('"Jane",25');
        });

        it('should handle empty data', () => {
            const result = ReportExportService.generateCSV([], [{ key: 'name', label: 'Name' }]);

            expect(result).toBe('"Name"');
        });

        it('should escape quotes in values', () => {
            const data = [{ name: 'John "Jack" Doe' }];
            const headers = [{ key: 'name', label: 'Name' }];

            const result = ReportExportService.generateCSV(data, headers);

            expect(result).toContain('"John ""Jack"" Doe"');
        });

        it('should handle null and undefined values', () => {
            const data = [{ name: null, age: undefined }];
            const headers = [
                { key: 'name', label: 'Name' },
                { key: 'age', label: 'Age' },
            ];

            const result = ReportExportService.generateCSV(data, headers);

            expect(result).toContain('"",""');
        });

        it('should handle numeric values without quotes', () => {
            const data = [{ amount: 1000, price: 99.99 }];
            const headers = [
                { key: 'amount', label: 'Amount' },
                { key: 'price', label: 'Price' },
            ];

            const result = ReportExportService.generateCSV(data, headers);

            expect(result).toContain('1000,99.99');
        });
    });

    describe('generatePDF', () => {
        it('should generate PDF with correct config', async () => {
            const mockConfig = {
                format: 'A4',
                model: 'modern',
                showQRCode: true,
                includeTerms: false,
            };
            const mockPdf = Buffer.from('PDF content');

            vi.mocked(PrintConfigService.getConfig).mockResolvedValue(mockConfig);
            vi.mocked(PrintService.generatePDF).mockResolvedValue(mockPdf);

            const result = await ReportExportService.generatePDF(
                'Sales Report',
                { total: 1000 },
                'vendas',
                { startDate: '2026-01-01', endDate: '2026-01-31' },
                { id: 'store-1', name: 'Store 1' }
            );

            expect(result).toBeInstanceOf(Buffer);
            expect(PrintConfigService.getConfig).toHaveBeenCalledWith('store-1', 'relatorio');
        });

        it('should use default config when storeId is not available', async () => {
            vi.mocked(PrintConfigService.getConfig).mockResolvedValue({
                format: 'A4',
                model: 'modern',
                showQRCode: false,
                includeTerms: false,
            });
            vi.mocked(PrintService.generatePDF).mockResolvedValue(Buffer.from('pdf'));

            await ReportExportService.generatePDF('Report', {}, 'type', {}, null);

            expect(PrintConfigService.getConfig).not.toHaveBeenCalled();
        });

        it('should generate PDF with financeiro type', async () => {
            const mockConfig = { format: 'A4', model: 'classic', showQRCode: false, includeTerms: false };
            vi.mocked(PrintConfigService.getConfig).mockResolvedValue(mockConfig);
            vi.mocked(PrintService.generatePDF).mockResolvedValue(Buffer.from('pdf'));

            const data = { totalIn: 5000, totalOut: 3000, netBalance: 2000 };

            await ReportExportService.generatePDF('Financial', data, 'financeiro', {}, { id: 'store-1' });

            expect(PrintService.generatePDF).toHaveBeenCalled();
        });
    });
});

/**
 * Unit tests for EmployeePdfService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../src/modules/print/print.service.js', () => ({
    PrintService: {
        getClosingEmployeeData: vi.fn(),
        getTemplateForDoc: vi.fn(),
        getBaseTemplate: vi.fn(),
        generatePDF: vi.fn(),
    },
}));

vi.mock('../../../src/modules/print/print-config.service.js', () => ({
    PrintConfigService: {
        getConfig: vi.fn(),
    },
}));

import { EmployeePdfService } from '../../../src/modules/employees/employee-pdf.service.js';
import { PrintService } from '../../../src/modules/print/print.service.js';
import { PrintConfigService } from '../../../src/modules/print/print-config.service.js';

describe('EmployeePdfService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('generateClosingPDF', () => {
        it('should generate PDF with correct data', async () => {
            const mockClosingData = {
                employee: { name: 'John', id: 'emp-1' },
                store: { name: 'Store 1' },
                sales: [],
                totalSales: 0,
            };
            const mockConfig = {
                format: 'A4',
                model: 'classic',
                showQRCode: false,
                includeTerms: false,
            };
            const mockTemplate = '<html>Template</html>';
            const mockPdf = Buffer.from('PDF content');

            vi.mocked(PrintService.getClosingEmployeeData).mockResolvedValue(mockClosingData);
            vi.mocked(PrintConfigService.getConfig).mockResolvedValue(mockConfig);
            vi.mocked(PrintService.getTemplateForDoc).mockReturnValue('<div>Content</div>');
            vi.mocked(PrintService.getBaseTemplate).mockReturnValue(mockTemplate);
            vi.mocked(PrintService.generatePDF).mockResolvedValue(mockPdf);

            const result = await EmployeePdfService.generateClosingPDF('store-1', 'emp-1', '2026-01');

            expect(result).toBeInstanceOf(Buffer);
            expect(PrintService.getClosingEmployeeData).toHaveBeenCalledWith('store-1', 'emp-1', '2026-01');
            expect(PrintConfigService.getConfig).toHaveBeenCalledWith('store-1', 'fechamento_colaborador');
        });

        it('should use default options when config is missing', async () => {
            const mockClosingData = { employee: { name: 'John' }, store: { name: 'Store' }, sales: [], totalSales: 0 };
            const mockConfig = {}; // Empty config

            vi.mocked(PrintService.getClosingEmployeeData).mockResolvedValue(mockClosingData);
            vi.mocked(PrintConfigService.getConfig).mockResolvedValue(mockConfig);
            vi.mocked(PrintService.getTemplateForDoc).mockReturnValue('<div>Content</div>');
            vi.mocked(PrintService.getBaseTemplate).mockReturnValue('<html/>');
            vi.mocked(PrintService.generatePDF).mockResolvedValue(Buffer.from('pdf'));

            await EmployeePdfService.generateClosingPDF('store-1', 'emp-1', '2026-01');

            expect(PrintService.generatePDF).toHaveBeenCalled();
        });
    });
});

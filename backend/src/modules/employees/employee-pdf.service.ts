import { PrintService, PrintOptions } from '../print/print.service.js';
import { PrintConfigService } from '../print/print-config.service.js';
import { prisma } from '../../config/database.js';
import { NotFoundError } from '../../utils/errors.js';

export class EmployeePdfService {
    /**
     * REFACTORED: Agora usa o fluxo centralizado do PrintService
     * ✅ Busca dados via PrintService.getClosingEmployeeData
     * ✅ Busca config via PrintConfigService
     * ✅ Gera template via PrintService.getTemplateForDoc
     */
    static async generateClosingPDF(storeId: string, employeeId: string, month: string): Promise<Buffer> {
        // Usa o método centralizado do PrintService para buscar dados
        const closingData = await PrintService.getClosingEmployeeData(storeId, employeeId, month);

        // Busca configuração via PrintConfigService (não mais direto do Prisma)
        const config = await PrintConfigService.getConfig(storeId, 'fechamento_colaborador');

        const options: PrintOptions = {
            format: config.format as any || 'A4',
            model: config.model as any || 'classic',
            showQRCode: false,
            includeTerms: false
        };

        // Usa o fluxo centralizado de template
        const content = await PrintService.getTemplateForDoc('fechamento_colaborador', closingData, config, options);
        const template = PrintService.getBaseTemplate(content, closingData.store, options);
        
        return await PrintService.generatePDF(template, options);
    }
}

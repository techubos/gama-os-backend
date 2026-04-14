import { Request, Response } from 'express';
import { PrintService, PrintOptions } from './print.service.js';
import { logger } from '../../config/logger.js';
import { StoreService } from '../stores/store.service.js';
import { PrintConfigService } from './print-config.service.js';
import { AuditService } from '../../services/audit-service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { prisma } from '../../config/database.js';

export class PrintController {
    static async printOS(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const docType = typeof authReq.query.type === 'string' ? authReq.query.type : 'os_entrada';
            const { id } = authReq.params;

            const os = await PrintService.getOSPrintData(storeId, id as string);
            const config = await PrintConfigService.getConfig(storeId, docType as string);

            const options: PrintOptions = {
                format: config.format as any,
                model: config.model as any,
                showQRCode: config.showQRCode,
                includeTerms: config.includeTerms
            };

            const content = await PrintService.getTemplateForDoc(docType, os, config, options);

            // Controle de Reimpressão (Detecção de Segunda Via)
            const printCount = await prisma.auditLog.count({
                where: { storeId, action: 'PRINT_OS', recordId: os.id }
            });
            if (printCount > 0) options.watermark = 'SEGUNDA VIA';

            const finalHtml = PrintService.getBaseTemplate(content, os.store, options);
            const pdfBuffer = await PrintService.generatePDF(finalHtml, options);

            // Audit Log para Impressão de OS
            if (!authReq.user?.sub) { res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }); return; }
            await AuditService.log({
                storeId,
                userId: authReq.user.sub,
                action: 'PRINT_OS',
                module: 'PRINT',
                recordId: os.id,
                recordType: 'ServiceOrder',
                metadata: { docType, osNumber: os.osNumber, options }
            });

            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="${docType}-${os.osNumber}.pdf"`);
            res.send(pdfBuffer);

        } catch (error: any) {
            logger.error('Erro ao gerar PDF de OS:', error);
            res.status(error.statusCode || 500).json({ error: error.message });
        }
    }

    static async printSale(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const docType = typeof authReq.query.type === 'string' ? authReq.query.type : 'venda_pdv';
            const { id } = authReq.params;

            const sale = await PrintService.getSalePrintData(storeId, id as string);
            const config = await PrintConfigService.getConfig(storeId, docType as string);

            const options: PrintOptions = {
                format: config.format as any,
                model: config.model as any,
                showQRCode: config.showQRCode,
                includeTerms: config.includeTerms
            };

            const content = await PrintService.getTemplateForDoc(docType, sale, config, options);

            // Controle de Reimpressão (Detecção de Segunda Via)
            const printCount = await prisma.auditLog.count({
                where: { storeId, action: 'PRINT_SALE', recordId: sale.id }
            });
            if (printCount > 0) options.watermark = 'SEGUNDA VIA';

            const finalHtml = PrintService.getBaseTemplate(content, sale.store, options);
            const pdfBuffer = await PrintService.generatePDF(finalHtml, options);

            // Audit Log para Impressão de Venda
            if (!authReq.user?.sub) { res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }); return; }
            await AuditService.log({
                storeId,
                userId: authReq.user.sub,
                action: 'PRINT_SALE',
                module: 'PRINT',
                recordId: sale.id,
                recordType: 'Sale',
                metadata: { docType, saleNumber: sale.number, options }
            });

            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="${docType}-${sale.number}.pdf"`);
            res.send(pdfBuffer);

        } catch (error: any) {
            logger.error('Erro ao gerar PDF de Venda:', error);
            res.status(error.statusCode || 500).json({ error: error.message });
        }
    }

    static async printTradeIn(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const docType = typeof authReq.query.type === 'string' ? authReq.query.type : 'termo_compra';
            const { id } = authReq.params;

            const tradeIn = await PrintService.getTradeInPrintData(storeId, id as string);
            const config = await PrintConfigService.getConfig(storeId, docType as string);

            const options: PrintOptions = {
                format: config.format as any,
                model: config.model as any,
                showQRCode: config.showQRCode,
                includeTerms: config.includeTerms
            };

            const content = await PrintService.getTemplateForDoc(docType, tradeIn, config, options);

            const printCount = await prisma.auditLog.count({
                where: { storeId, action: 'PRINT_TRADEIN', recordId: tradeIn.id }
            });
            if (printCount > 0) options.watermark = 'SEGUNDA VIA';

            const finalHtml = PrintService.getBaseTemplate(content, tradeIn.store, options);
            const pdfBuffer = await PrintService.generatePDF(finalHtml, options);

            if (!authReq.user?.sub) { res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }); return; }
            await AuditService.log({
                storeId,
                userId: authReq.user.sub,
                action: 'PRINT_TRADEIN',
                module: 'PRINT',
                recordId: tradeIn.id,
                recordType: 'DeviceTradeIn',
                metadata: { docType, options }
            });

            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="${docType}-${String(tradeIn.id).slice(-6)}.pdf"`);
            res.send(pdfBuffer);
        } catch (error: any) {
            logger.error('Erro ao gerar PDF de Troca:', error);
            res.status(error.statusCode || 500).json({ error: error.message });
        }
    }

    static async printQuote(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const docType = typeof authReq.query.type === 'string' ? authReq.query.type : 'orcamento';
            const { id } = authReq.params;

            const quote = await PrintService.getQuotePrintData(storeId, id as string);
            const config = await PrintConfigService.getConfig(storeId, docType as string);

            const options: PrintOptions = {
                format: config.format as any,
                model: config.model as any,
                showQRCode: config.showQRCode,
                includeTerms: config.includeTerms
            };

            const content = await PrintService.getTemplateForDoc(docType, quote, config, options);

            const printCount = await prisma.auditLog.count({
                where: { storeId, action: 'PRINT_QUOTE', recordId: quote.id }
            });
            if (printCount > 0) options.watermark = 'SEGUNDA VIA';

            const finalHtml = PrintService.getBaseTemplate(content, quote.store, options);
            const pdfBuffer = await PrintService.generatePDF(finalHtml, options);

            if (!authReq.user?.sub) { res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }); return; }
            await AuditService.log({
                storeId,
                userId: authReq.user.sub,
                action: 'PRINT_QUOTE',
                module: 'PRINT',
                recordId: quote.id,
                recordType: 'Quote',
                metadata: { docType, quoteNumber: quote.number, options }
            });

            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="${docType}-${quote.number}.pdf"`);
            res.send(pdfBuffer);

        } catch (error: any) {
            logger.error('Erro ao gerar PDF de Orçamento:', error);
            res.status(error.statusCode || 500).json({ error: error.message });
        }
    }

    static async printStockMovement(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const docType = 'movimentacao_estoque';
            const { id } = authReq.params;

            const movement = await PrintService.getMovementPrintData(storeId, id as string);
            const config = await PrintConfigService.getConfig(storeId, docType);

            const options: PrintOptions = {
                format: config.format as any,
                model: config.model as any,
                showQRCode: config.showQRCode,
                includeTerms: false
            };

            const content = await PrintService.getTemplateForDoc(docType, movement, config, options);

            const finalHtml = PrintService.getBaseTemplate(content, movement.store, options);
            const pdfBuffer = await PrintService.generatePDF(finalHtml, options);

            if (!authReq.user?.sub) { res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }); return; }
            await AuditService.log({
                storeId,
                userId: authReq.user.sub,
                action: 'PRINT_MOVEMENT',
                module: 'PRINT',
                recordId: movement.id,
                recordType: 'StockMovement',
                metadata: { docType, options }
            });

            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="movimentacao-${movement.id.slice(0, 8)}.pdf"`);
            res.send(pdfBuffer);

        } catch (error: any) {
            logger.error('Erro ao gerar PDF de Movimentação:', error);
            res.status(error.statusCode || 500).json({ error: error.message });
        }
    }

    static async printShoppingList(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const docType = 'lista_compras';

            const data = await PrintService.getShoppingListPrintData(storeId);
            const config = await PrintConfigService.getConfig(storeId, docType);

            const options: PrintOptions = {
                format: 'A4',
                model: 'classic',
                showQRCode: false,
                includeTerms: false
            };

            const content = await PrintService.getTemplateForDoc(docType, data, config, options);

            const finalHtml = PrintService.getBaseTemplate(content, data.store, options);
            const pdfBuffer = await PrintService.generatePDF(finalHtml, options);

            if (!authReq.user?.sub) { res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }); return; }
            await AuditService.log({
                storeId,
                userId: authReq.user.sub,
                action: 'PRINT_SHOPPING_LIST',
                module: 'PRINT',
                recordId: 'SHOPPING_LIST',
                recordType: 'Inventory',
                metadata: { docType, options }
            });

            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="lista-compras.pdf"`);
            res.send(pdfBuffer);

        } catch (error: any) {
            logger.error('Erro ao gerar PDF de Lista de Compras:', error);
            res.status(error.statusCode || 500).json({ error: error.message });
        }
    }

    static async getConfigs(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const configs = await PrintConfigService.getAllConfigs(authReq.storeId);
            res.json(configs);
        } catch (error: any) {
            logger.error('Erro ao buscar configurações de impressão:', error);
            res.status(500).json({ error: 'Erro interno ao buscar configurações.' });
        }
    }

    static async updateConfig(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = req.body;
            const config = await PrintConfigService.upsertConfig(authReq.storeId, data);

            if (!authReq.user?.sub) { res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }); return; }
            await AuditService.log({
                storeId: authReq.storeId,
                userId: authReq.user.sub,
                action: 'UPDATE_PRINT_CONFIG',
                module: 'PRINT',
                metadata: { docType: data.docType, options: data }
            });

            res.json(config);
        } catch (error: any) {
            logger.error('Erro ao salvar configuração de impressão:', error);
            res.status(500).json({ error: 'Erro interno ao salvar configuração.' });
        }
    }

    static async updateGlobalConfig(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const data = req.body;
            await PrintConfigService.updateGlobalInfo(authReq.storeId, data);

            if (!authReq.user?.sub) { res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }); return; }
            await AuditService.log({
                storeId: authReq.storeId,
                userId: authReq.user.sub,
                action: 'UPDATE_PRINT_GLOBAL_CONFIG',
                module: 'PRINT',
                metadata: { options: data }
            });

            res.json({ message: 'Configurações globais atualizadas com sucesso.' });
        } catch (error: any) {
            logger.error('Erro ao salvar configurações globais:', error);
            res.status(500).json({ error: 'Erro interno ao salvar configurações globais.' });
        }
    }

    static async previewHtml(req: Request, res: Response): Promise<void> {
        try {
            const { docType, data, config, options } = req.body;
            logger.info(`[PRINT] Gerando preview para ${docType}`, { options });

            // Renderiza o template do documento
            const content = await PrintService.getTemplateForDoc(docType, data, config, options);
            const store = {
                name: config.name,
                cnpj: config.cnpj,
                address: config.address,
                whatsapp: config.whatsapp,
                logoUrl: config.logoUrl
            };

            const finalHtml = PrintService.getBaseTemplate(content, store as any, options);

            res.json({ html: finalHtml });
        } catch (error: any) {
            logger.error('Erro ao gerar HTML de preview:', error);
            res.status(500).json({ error: 'Erro interno do servidor' });
        }
    }

    static async printClosing(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const userId = authReq.params.userId as string;
            const month = authReq.params.month as string;

            // Busca dados do fechamento do colaborador
            const closingData = await PrintService.getClosingEmployeeData(storeId, userId, month);

            // Busca configuração de impressão padrão para fechamento
            const config = await PrintConfigService.getConfig(storeId, 'fechamento_colaborador');

            const options: PrintOptions = {
                format: config.format as any || 'A4',
                model: config.model as any || 'classic',
                showQRCode: false,
                includeTerms: false
            };

            // Gera conteúdo do documento
            const content = await PrintService.getTemplateForDoc('fechamento_colaborador', closingData, config, options);

            // Gera PDF
            const finalHtml = PrintService.getBaseTemplate(content, closingData.store, options);
            const pdfBuffer = await PrintService.generatePDF(finalHtml, options);

            // Audit Log
            if (!authReq.user?.sub) { res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }); return; }
            await AuditService.log({
                storeId,
                userId: authReq.user.sub,
                action: 'PRINT_CLOSING',
                module: 'PRINT',
                recordId: userId,
                recordType: 'EmployeeClosing',
                metadata: { month, employeeId: userId }
            });

            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="fechamento-${closingData.name}-${month}.pdf"`);
            res.send(pdfBuffer);

        } catch (error: any) {
            logger.error('Erro ao gerar PDF de fechamento:', error);
            res.status(error.statusCode || 500).json({ error: error.message });
        }
    }

    /**
     * Busca dados de exemplo para preview de impressão
     * Retorna o registro mais recente de cada tipo de documento
     */
    static async getSampleData(req: Request, res: Response): Promise<void> {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const docType = authReq.params.docType as string;

            let sampleData: any = null;

            switch (docType) {
                case 'os_entrada':
                case 'os_garantia':
                case 'garantia':
                case 'os_orcamento':
                case 'orcamento':
                case 'os_entrega':
                case 'termo_troca': {
                    const os = await prisma.serviceOrder.findFirst({
                        where: { storeId },
                        orderBy: { createdAt: 'desc' },
                        include: { client: true, store: true }
                    });
                    if (os) sampleData = await PrintService.getOSPrintData(storeId, os.id);
                    break;
                }
                case 'venda_pdv':
                case 'venda_aparelho': {
                    const sale = await prisma.sale.findFirst({
                        where: { storeId },
                        orderBy: { createdAt: 'desc' },
                        include: { client: true, store: true }
                    });
                    if (sale) sampleData = await PrintService.getSalePrintData(storeId, sale.id);
                    break;
                }
                case 'termo_compra': {
                    const purchase = await prisma.devicePurchase.findFirst({
                        where: { storeId },
                        orderBy: { createdAt: 'desc' },
                        include: { store: true, deviceUnit: true, createdBy: true }
                    });
                    if (purchase) sampleData = await PrintService.getPurchasePrintData(storeId, purchase.id);
                    break;
                }
                case 'movimentacao_estoque': {
                    const movement = await prisma.stockMovement.findFirst({
                        where: { storeId },
                        orderBy: { createdAt: 'desc' },
                        include: { store: true }
                    });
                    if (movement) sampleData = await PrintService.getMovementPrintData(storeId, movement.id);
                    break;
                }
                case 'lista_compras':
                    sampleData = await PrintService.getShoppingListPrintData(storeId);
                    break;
                default: {
                    const genericOs = await prisma.serviceOrder.findFirst({
                        where: { storeId },
                        orderBy: { createdAt: 'desc' }
                    });
                    if (genericOs) sampleData = await PrintService.getOSPrintData(storeId, genericOs.id);
                }
            }

            if (!sampleData) {
                res.status(404).json({ error: 'Nenhum dado disponível para preview' });
                return;
            }

            res.json(sampleData);
        } catch (error: any) {
            logger.error('Erro ao buscar dados de sample:', error);
            res.status(500).json({ error: 'Erro interno do servidor' });
        }
    }
}

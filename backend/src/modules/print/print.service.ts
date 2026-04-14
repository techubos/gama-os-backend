// import puppeteer from 'puppeteer'; // Movido para dynamic import no getBrowser
import { prisma } from '../../config/database.js';
import { NotFoundError, AppError } from '../../utils/errors.js';
import { logger } from '../../config/logger.js';
import QRCode from 'qrcode';
import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';

const window = new JSDOM('').window;
const DOMPurify = createDOMPurify(window);

export interface PrintOptions {
    format: 'A4' | 'A5' | '80mm' | '52mm' | 'A4 · 2 Vias';
    model: 'classic' | 'modern' | 'compact';
    showQRCode?: boolean;
    includeTerms?: boolean;
    watermark?: string;
    margin?: {
        top?: string;
        right?: string;
        bottom?: string;
        left?: string;
    };
}

/**
 * Timeout máximo para geração de PDF (30s conforme plano).
 * Após este tempo, o browser é forçado a fechar.
 */
const PDF_GENERATION_TIMEOUT_MS = 30000;

/**
 * Browser Pool - Singleton para reutilizar instância do Puppeteer
 *
 * Evita criar novo browser (150-300MB) a cada requisição.
 * O browser é reutilizado entre requisições, fechando apenas pages.
 */
let browserInstance: any = null;
let browserCreatedAt: number = 0;
const BROWSER_MAX_AGE_MS = 10 * 60 * 1000; // 10 minutos - recria browser periodicamente

export class PrintService {
    private static async getBrowser() {
        const puppeteer = await import('puppeteer');

        // Verificar se há browser existente válido
        if (browserInstance && browserCreatedAt > 0) {
            const browserAge = Date.now() - browserCreatedAt;
            const isConnected = browserInstance.connected;

            // Recriar se muito antigo ou desconectado
            if (browserAge > BROWSER_MAX_AGE_MS || !isConnected) {
                logger.info('[PrintService] Browser pool: closing old browser, creating new one');
                try {
                    await browserInstance.close();
                } catch (e) {
                    // Ignora erro ao fechar
                }
                browserInstance = null;
            }
        }

        // Criar novo browser se necessário
        if (!browserInstance) {
            browserInstance = await puppeteer.default.launch({
                headless: true,
                args: [
                    '--no-sandbox',
                    '--disable-setuid-sandbox',
                    '--disable-dev-shm-usage',
                    '--disable-gpu',
                    '--single-process' // Reduz memory usage
                ]
            });
            browserCreatedAt = Date.now();
            logger.info('[PrintService] Browser pool: new browser launched');
        }

        return browserInstance;
    }

    static async generatePDF(html: string, options: PrintOptions): Promise<Buffer> {
        let browser;
        let timedOut = false;

        try {
            browser = await this.getBrowser();
            const page = await browser.newPage();

            // Timeout wrapper para evitar hanging
            const timeoutPromise = new Promise<never>((_, reject) => {
                setTimeout(() => {
                    timedOut = true;
                    reject(new AppError('Timeout durante geração do PDF (30s). Tente novamente.', 408));
                }, PDF_GENERATION_TIMEOUT_MS);
            });

            // Race between PDF generation and timeout
            const pdfPromise = (async () => {
                // Sanitizar HTML para prevenir XSS
                const sanitizedHtml = DOMPurify.sanitize(html, {
                    ALLOWED_TAGS: ['html', 'head', 'body', 'style', 'div', 'span', 'p', 'br', 'table', 'tr', 'td', 'th', 'thead', 'tbody', 'img', 'svg', 'path', 'rect', 'circle', 'line', 'polyline', 'polygon', 'text', 'tspan', 'font', 'strong', 'b', 'i', 'em', 'u', 's', 'strike', 'sup', 'sub', 'small', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'a', 'hr', 'pre', 'code'],
                    ALLOWED_ATTR: ['style', 'class', 'id', 'href', 'src', 'width', 'height', 'viewBox', 'fill', 'stroke', 'stroke-width', 'd', 'cx', 'cy', 'r', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'points', 'transform', 'text-anchor', 'dominant-baseline', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'opacity', 'xmlns'],
                    FORCE_BODY: false,
                    ALLOW_UNKNOWN_PROTOCOLS: false
                });

                // Timeout de 20s para carregar o conteúdo
                await page.setContent(sanitizedHtml, {
                    waitUntil: 'networkidle0',
                    timeout: 20000
                });

                let pdfOptions: any = {
                    printBackground: true,
                    margin: options.margin || { top: '10mm', right: '10mm', bottom: '10mm', left: '10mm' }
                };

                switch (options.format) {
                    case 'A4':
                        pdfOptions.format = 'A4';
                        break;
                    case 'A5':
                        pdfOptions.format = 'A5';
                        break;
                    case '80mm':
                        pdfOptions.width = '80mm';
                        pdfOptions.height = 'auto';
                        break;
                    case '52mm':
                        pdfOptions.width = '52mm';
                        pdfOptions.height = 'auto';
                        break;
                    case 'A4 · 2 Vias':
                        pdfOptions.format = 'A4';
                        break;
                }

                const pdfBuffer = await page.pdf(pdfOptions);
                return Buffer.from(pdfBuffer);
            })();

            return await Promise.race([pdfPromise, timeoutPromise]);
        } catch (error: any) {
            if (timedOut) {
                logger.error('PDF generation timed out after 30s');
            } else {
                logger.error('Erro na geração do PDF', { error: error.message });
            }
            throw new AppError(
                timedOut
                    ? 'Timeout durante geração do PDF. Tente novamente.'
                    : `Erro ao gerar PDF: ${error.message}`,
                timedOut ? 408 : 500
            );
        }
        // NOTE: Browser is NOT closed here - it's managed by the browser pool (getBrowser)
        // which reuses browser instances for 10 minutes to avoid 150-300MB overhead per request.
    }

    static async getOSPrintData(storeId: string, osId: string) {
        const os = await prisma.serviceOrder.findFirst({
            where: { id: osId, storeId },
            include: {
                client: true,
                technician: { select: { name: true } },
                store: true
            }
        });

        if (!os) throw new NotFoundError('Ordem de Serviço');

        return os;
    }

    static async getSalePrintData(storeId: string, saleId: string) {
        const sale = await prisma.sale.findFirst({
            where: { id: saleId, storeId },
            include: {
                client: true,
                store: true
            }
        });

        if (!sale) throw new NotFoundError('Venda');

        let deviceInfo: any = {};
        const items = (sale.items as any[]) || [];
        const deviceItem = items.find((item: any) => item.deviceUnitId);
        const productId = items[0]?.productId;

        if (deviceItem?.deviceUnitId) {
            const deviceUnit = await prisma.deviceUnit.findFirst({
                where: { id: deviceItem.deviceUnitId, storeId },
                include: { product: true }
            });
            if (deviceUnit) {
                deviceInfo = {
                    brand: deviceUnit.brand,
                    model: deviceUnit.model,
                    imei: deviceUnit.imei,
                    serial: deviceUnit.serialNumber,
                    condition: deviceUnit.condition,
                    warrantyDays: deviceUnit.product?.warrantyDays || 90,
                };
            }
        } else if (productId) {
            const product = await prisma.product.findFirst({ where: { id: productId, storeId } });
            if (product) {
                deviceInfo = {
                    brand: product.brand,
                    model: product.name,
                    imei: '',
                    serial: '',
                    condition: 'Novo',
                    warrantyDays: product.warrantyDays || 90,
                };
            }
        }

        return {
            ...sale,
            ...deviceInfo,
        };
    }

    static async getTradeInPrintData(storeId: string, tradeInId: string) {
        const tradeIn = await prisma.deviceTradeIn.findFirst({
            where: { id: tradeInId, storeId },
            include: {
                store: true,
                deviceUnit: true,
                client: true,
                sale: true,
            }
        });

        if (!tradeIn) throw new NotFoundError('Troca');

        return {
            ...tradeIn,
            brand: tradeIn.deviceUnit?.brand,
            model: tradeIn.deviceUnit?.model,
            imei: tradeIn.deviceUnit?.imei,
            client: tradeIn.client,
            store: tradeIn.store,
        };
    }

    static async getPurchasePrintData(storeId: string, purchaseId: string) {
        const purchase = await prisma.devicePurchase.findFirst({
            where: { id: purchaseId, storeId },
            include: {
                store: true,
                deviceUnit: true,
                createdBy: true
            }
        });

        if (!purchase) throw new NotFoundError('Compra de Aparelho');

        return {
            ...purchase,
            brand: purchase.deviceUnit?.brand,
            model: purchase.deviceUnit?.model,
            imei: purchase.deviceUnit?.imei,
        };
    }

    static async getQuotePrintData(storeId: string, quoteId: string) {
        const quote = await prisma.quote.findFirst({
            where: { id: quoteId, storeId },
            include: {
                client: true,
                store: true,
                scenarios: {
                    include: { items: true }
                }
            }
        });

        if (!quote) throw new NotFoundError('Orçamento');

        const scenario = quote.scenarios.find((s: any) => s.isRecommended) || quote.scenarios[0];

        let laborCost = 0;
        let partsCost = 0;

        if (scenario) {
            scenario.items.forEach((item: any) => {
                if (item.type === 'SERVICE') {
                    laborCost += item.price * item.quantity;
                } else {
                    partsCost += item.price * item.quantity;
                }
            });
        }

        return {
            ...quote,
            laborCost,
            partsCost,
            totalAmount: scenario ? scenario.netAmount : 0
        };
    }

    static async getMovementPrintData(storeId: string, movementId: string) {
        const movement = await prisma.stockMovement.findFirst({
            where: { id: movementId, storeId },
            include: {
                product: true
            }
        });

        if (!movement) throw new NotFoundError('Movimentação');

        // SECURITY: Added storeId to prevent cross-tenant data leak
        const operator = await prisma.user.findUnique({
            where: { id: movement.operatorId, storeId }
        });

        const store = await prisma.store.findUnique({
            where: { id: storeId }
        });

        return {
            ...movement,
            operator,
            store
        };
    }

    static async getClosingEmployeeData(storeId: string, employeeId: string, month: string) {
        const [year, mon] = month.split('-').map(Number);
        const startOfMonth = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0, 0));
        const endOfMonth = new Date(Date.UTC(year, mon, 0, 23, 59, 59, 999));

        const employee = await prisma.user.findUnique({
            where: { id: employeeId, storeId },
            include: {
                commissions: {
                    where: {
                        storeId,
                        createdAt: {
                            gte: startOfMonth,
                            lte: endOfMonth
                        }
                    },
                    orderBy: { createdAt: 'desc' }
                },
                store: true
            }
        });

        if (!employee) throw new NotFoundError('Funcionário');

        const totalCommissions = employee.commissions.reduce((acc: number, c: any) => acc + (c.amount || 0), 0);
        const baseSalary = Number(employee.baseSalary || 0);
        const totalAmount = baseSalary + totalCommissions;

        return {
            ...employee,
            month,
            totalCommissions,
            baseSalary,
            totalAmount,
            formattedMonth: new Date(`${month}-01T12:00:00`).toLocaleString('pt-BR', { month: 'long', year: 'numeric' })
        };
    }

    static async getShoppingListPrintData(storeId: string) {
        // Use raw query to filter products where stock <= minStock
        // This is more efficient than fetching all and filtering in memory
        const lowStock = await prisma.$queryRaw<any[]>`
            SELECT id, name, sku, stock, "minStock", "salePrice", "costPrice"
            FROM "Product"
            WHERE "storeId" = ${storeId}
              AND "stock" <= "minStock"
              AND "isOnDemand" = false
            ORDER BY "stock" ASC
            LIMIT 1000
        `;

        const store = await prisma.store.findUnique({
            where: { id: storeId }
        });

        return {
            products: lowStock,
            store
        };
    }

    /**
     * Gera o HTML base com o design system para os templates
     */
    static getBaseTemplate(content: string, storeData: any, options: PrintOptions) {
        const isThermal = options.format === '80mm' || options.format === '52mm';
        const isA42Vias = options.format === 'A4 · 2 Vias';
        const formatClass = options.format.toLowerCase().replace(/[^a-z0-9]/g, '-');
        const modelClass = `model-${options.model || 'classic'}`;

        const finalContent = isA42Vias ? `
            <div class="two-column-layout">
                <div class="via">
                    <div class="via-tag">VIA CLIENTE</div>
                    ${content}
                </div>
                <div class="divider-line"></div>
                <div class="via">
                    <div class="via-tag">VIA LOJA</div>
                    ${content}
                </div>
            </div>
        ` : content;

        return `
            <!DOCTYPE html>
            <html lang="pt-BR">
            <head>
                <meta charset="UTF-8">
                <style>
                    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;700&display=swap');
                    
                    :root {
                        --primary: #000000;
                        --text-main: #111827;
                        --text-muted: #4B5563;
                        --border: #000000;
                        --bg-soft: #F9FAFB;
                        --font-mono: 'JetBrains Mono', monospace;
                    }

                    * { box-sizing: border-box; margin: 0; padding: 0; }

                    body {
                        font-family: 'Inter', sans-serif;
                        color: var(--text-main);
                        background: white;
                        line-height: 1.4;
                        font-size: ${isThermal ? '11px' : '12px'};
                    }

                    .print-container {
                        width: 100%;
                        margin: 0 auto;
                        padding: ${isThermal ? '2mm' : '8mm'};
                    }

                    /* ---------------------------------------------------------
                       MODELO: CLASSIC (BORDAS SÓLIDAS, TRADICIONAL) 
                    --------------------------------------------------------- */
                    .model-classic .header {
                        border: 2px solid #000;
                        padding: 10px;
                        margin-bottom: 20px;
                    }
                    .model-classic .section {
                        border: 1px solid #000;
                        padding: 10px;
                        margin-bottom: 15px;
                    }
                    .model-classic .section-title {
                        background: #000;
                        color: #fff;
                        padding: 4px 8px;
                        font-size: 11px;
                        font-weight: 800;
                        text-transform: uppercase;
                        margin-bottom: 10px;
                    }
                    .model-classic table {
                        width: 100%;
                        border-collapse: collapse;
                        border: 1px solid #000;
                    }
                    .model-classic th {
                        background: #f3f4f6;
                        border-bottom: 2px solid #000;
                        padding: 8px;
                        text-align: left;
                        text-transform: uppercase;
                        font-size: 10px;
                    }
                    .model-classic td {
                        border-bottom: 1px solid #000;
                        padding: 8px;
                    }

                    /* ---------------------------------------------------------
                       MODELO: MODERN (PREMIUM, SEM BORDAS, MINIMALISTA) 
                    --------------------------------------------------------- */
                    .model-modern {
                        --primary: #2563eb;
                        --text-main: #1f2937;
                    }
                    .model-modern .header {
                        display: flex;
                        justify-content: space-between;
                        padding-bottom: 30px;
                        margin-bottom: 30px;
                        border-bottom: 1px solid #e5e7eb;
                    }
                    .model-modern .section {
                        margin-bottom: 30px;
                    }
                    .model-modern .section-title {
                        color: var(--primary);
                        font-size: 14px;
                        font-weight: 800;
                        text-transform: uppercase;
                        letter-spacing: 1px;
                        margin-bottom: 12px;
                        border-left: 4px solid var(--primary);
                        padding-left: 10px;
                    }
                    .model-modern table {
                        width: 100%;
                        border-collapse: collapse;
                    }
                    .model-modern th {
                        color: var(--text-muted);
                        border-bottom: 2px solid #f3f4f6;
                        padding: 12px 8px;
                        text-align: left;
                        font-weight: 600;
                    }
                    .model-modern td {
                        padding: 12px 8px;
                        border-bottom: 1px solid #f3f4f6;
                    }
                    .model-modern .field-label {
                        color: var(--text-muted);
                        font-size: 10px;
                        font-weight: 600;
                    }
                    .model-modern .field-value {
                        font-weight: 600;
                        font-size: 13px;
                    }

                    /* ---------------------------------------------------------
                       MODELO: COMPACT (ESTREITO, TÉRMICO) 
                    --------------------------------------------------------- */
                    .model-compact {
                        font-family: var(--font-mono);
                        line-height: 1.2;
                    }
                    .model-compact .header {
                        text-align: center;
                        border-bottom: 1px dashed #000;
                        padding-bottom: 10px;
                        margin-bottom: 10px;
                    }
                    .model-compact .store-info {
                        flex-direction: column;
                        align-items: center;
                        text-align: center;
                    }
                    .model-compact .grid {
                        display: block !important;
                    }
                    .model-compact .field {
                        margin-bottom: 8px;
                        border-bottom: 1px dotted #ccc;
                    }
                    .model-compact table {
                        font-size: 10px;
                    }
                    .model-compact .signatures {
                        display: block !important;
                    }
                    .model-compact .sig-block {
                        margin-top: 20px;
                    }

                    /* FORMATOS ESPECÍFICOS */
                    .format-80mm { width: 72mm; }
                    .format-52mm { width: 44mm; }
                    .format-a5 { width: 148mm; }
                    .format-a4 { width: 210mm; }
                    .format-a4-2-vias { width: 210mm; }

                    .header { display: flex; justify-content: space-between; align-items: flex-start; }
                    .store-info { display: flex; align-items: center; gap: 15px; }
                    .store-logo { 
                        width: 60px; height: 60px; background: #000; color: #fff;
                        display: center; align-items: center; justify-content: center;
                        font-size: 24px; font-weight: 900; border-radius: 4px; overflow: hidden;
                    }
                    .store-details h1 { font-size: 18px; font-weight: 900; }
                    .store-details p { font-size: 11px; color: var(--text-muted); }

                    .doc-info { text-align: right; }
                    .doc-title { font-size: 12px; font-weight: 800; color: var(--primary); text-transform: uppercase; }
                    .doc-number { font-size: 24px; font-weight: 900; margin-top: -5px; }

                    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; }
                    .field-label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: var(--text-muted); }
                    .field-value { font-size: 12px; font-weight: 600; }

                    .totals { margin-top: 20px; text-align: right; }
                    .total-row { display: flex; justify-content: flex-end; gap: 20px; font-size: 13px; font-weight: 600; margin-bottom: 4px; }
                    .grand-total { font-size: 20px; font-weight: 900; color: var(--primary); border-top: 2px solid var(--primary); margin-top: 8px; padding-top: 8px; }

                    .terms { font-size: 10px; color: var(--text-muted); text-align: justify; margin-top: 20px; padding: 10px; background: var(--bg-soft); border-radius: 4px; }

                    .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 40px; }
                    .sig-block { border-top: 1px solid #000; padding-top: 8px; text-align: center; }
                    .sig-line { font-size: 11px; font-weight: 700; }

                    .footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #e5e7eb; text-align: center; font-size: 10px; color: var(--text-muted); }

                    @media print {
                        body { background: white; -webkit-print-color-adjust: exact; }
                        .no-print { display: none; }
                    }
                </style>
            </head>
            <body class="${modelClass}">
                <div class="print-container format-${formatClass}">
                    ${options.watermark ? `<div class="watermark">${String(options.watermark).replace(/<[^>]*>/g, '')}</div>` : ''}
                    ${finalContent}
                </div>
            </body>
            </html>
        `;
    }

    static async getTemplateForDoc(docType: string, data: any, config: any, options: PrintOptions) {
        // Formatos comuns
        const formattedDate = new Date().toLocaleDateString('pt-BR');
        const isCompact = options.model === 'compact';

        const header = `
            <div class="header">
                <div class="store-info">
                    ${!isCompact ? `
                        <div class="store-logo">
                            ${config.logoUrl ? `<img src="${config.logoUrl}" style="width:100%;height:100%;object-fit:contain">` : (config.name || data.store?.name || 'G').charAt(0)}
                        </div>
                    ` : ''}
                    <div class="store-details">
                        <h1>${config.name || data.store?.name || 'GAMA OS'}</h1>
                        <p>${config.cnpj || data.store?.cnpj || ''}</p>
                        <div class="store-contact">
                            ${config.address || data.store?.address?.street || ''}<br>
                            ${config.whatsapp || data.store?.phone || ''} ${config.email ? `| ${config.email}` : ''}
                        </div>
                    </div>
                </div>
                <div class="doc-info">
                    <div class="doc-title">${this.getDocTitle(docType)}</div>
                    <div class="doc-number">#${data.osNumber || data.number || String(data.id).slice(-6).toUpperCase()}</div>
                    <div class="doc-date">${formattedDate}</div>
                </div>
            </div>
        `;

        let content = '';

        switch (docType) {
            case 'os_entrada':
                content = this.getOSInputTemplate(data, options);
                break;
            case 'os_garantia':
            case 'garantia':
                content = this.getWarrantyTemplate(data, options);
                break;
            case 'venda_pdv':
                content = this.getPDVTemplate(data, options);
                break;
            case 'venda_aparelho':
                content = this.getDeviceSaleTemplate(data, options);
                break;
            case 'termo_compra':
                content = this.getPurchaseTermTemplate(data, options);
                break;
            case 'os_orcamento':
            case 'orcamento':
                content = this.getQuoteTemplate(data, options);
                break;
            case 'os_entrega':
            case 'entrega_os':
                content = this.getDeliveryTemplate(data, options);
                break;
            case 'termo_troca':
                content = this.getExchangeTermTemplate(data, options);
                break;
            case 'movimentacao_estoque':
                content = this.getMovementTemplate(data, options);
                break;
            case 'lista_compras':
                content = this.getShoppingListTemplate(data, options);
                break;
            case 'fechamento_colaborador':
                content = this.getClosingTemplate(data, options);
                break;
            case 'fechamento':
                content = this.getClosingTemplate(data, options);
                break;
        }

        // Closing documents don't have terms or signatures
        const isClosingDoc = docType === 'fechamento_colaborador' || docType === 'fechamento';
        
        const termsArea = isClosingDoc ? '' : `
            <div class="section">
                <div class="section-title">Termos Jurídicos & Condições</div>
                <div class="terms">${config.terms || this.getDefaultTerms(docType)}</div>
            </div>
        `;

        const signatures = isClosingDoc ? '' : `
            <div class="signatures">
                <div class="sig-block">
                    <div class="sig-line">Assinatura do Cliente</div>
                    <div style="font-size: 9px; margin-top: 4px;">CPF: ${data.client?.cpfCnpj || '__________________'}</div>
                </div>
                <div class="sig-block">
                    <div class="sig-line">Responsável pela Loja</div>
                    <div style="font-size: 9px; margin-top: 4px;">${formattedDate}</div>
                </div>
            </div>
        `;

        // Gerar QR Code real se habilitado
        let qrCodeHtml = '';
        if (config.showQRCode && data.publicToken) {
            const qrUrl = this.buildQRCodeUrl(docType, data.publicToken);
            try {
                const qrDataUrl = await QRCode.toDataURL(qrUrl, {
                    width: 80,
                    margin: 1,
                    color: { dark: '#000000', light: '#ffffff' }
                });
                qrCodeHtml = `<img src="${qrDataUrl}" alt="QR Code" style="width:80px;height:80px;">`;
            } catch (err: any) {
                logger.error('Erro ao gerar QR Code', { error: err?.message || err });
                qrCodeHtml = '<div class="qr-code" style="width:80px;height:80px;background:#ccc;"></div>';
            }
        }

        const footer = `
            <div class="footer">
                <div class="footer-info">
                    Acesse seu documento online em: <strong>portal.gamaos.com.br</strong><br>
                    ID: ${data.publicToken || data.id}
                </div>
                ${qrCodeHtml ? `<div class="qr-code">${qrCodeHtml}</div>` : ''}
            </div>
        `;

        return header + content + termsArea + signatures + footer;
    }

    private static getDocTitle(type: string) {
        const titles: any = {
            os_entrada: 'Nota de Entrada (OS)',
            os_garantia: 'Certificado de Garantia',
            garantia: 'Certificado de Garantia',
            venda_pdv: 'Comprovante de Venda',
            venda_aparelho: 'Venda de Aparelho',
            termo_compra: 'Termo de Compra de Aparelho',
            os_orcamento: 'Orçamento Estimado',
            orcamento: 'Orçamento Estimado',
            os_entrega: 'Comprovante de Entrega',
            entrega_os: 'Comprovante de Entrega',
            termo_troca: 'Termo de Troca',
            movimentacao_estoque: 'Comprovante de Movimentação de Estoque',
            lista_compras: 'Lista de Reposição de Estoque',
            fechamento_colaborador: 'Fechamento de Colaborador',
            fechamento: 'Fechamento de Colaborador'
        };
        return titles[type] || 'Documento';
    }

    private static getDefaultTerms(type: string) {
        const terms: any = {
            os_entrada: "O cliente declara que o aparelho está nas condições descritas e autoriza a execução do diagnóstico e orçamento. Isenção de responsabilidade sobre perda de dados. Prazo de retirada: 90 dias.",
            os_garantia: "Esta garantia cobre defeitos de fabricação na peça substituída pelo prazo de 90 dias, conforme CDC. Não cobre mau uso, danos físicos ou contato com líquidos.",
            garantia: "Esta garantia cobre defeitos de fabricação na peça substituída pelo prazo de 90 dias, conforme CDC. Não cobre mau uso, danos físicos ou contato com líquidos.",
            venda_pdv: "Produto entregue em perfeito estado. Garantia de 90 dias conforme Código de Defesa do Consumidor.",
            venda_aparelho: "Aparelho vendido no estado em que se encontra, com garantia de funcionamento de 90 dias para vícios ocultos. IMEI verificado.",
            termo_compra: "O vendedor declara ser o legítimo proprietário do aparelho e assume total responsabilidade civil e criminal por sua procedência. Aparelho livre de restrições.",
            os_orcamento: "Orçamento válido por 7 dias. Sujeito a alteração de valores de peças conforme disponibilidade de mercado.",
            orcamento: "Orçamento válido por 7 dias. Sujeito a alteração de valores de peças conforme disponibilidade de mercado.",
            os_entrega: "Declaro ter recebido o equipamento em perfeitas condições, testado e aprovado. A garantia inicia-se nesta data.",
            entrega_os: "Declaro ter recebido o equipamento em perfeitas condições, testado e aprovado. A garantia inicia-se nesta data.",
            termo_troca: "Troca permitida apenas para produtos com defeito de fabricação. O produto deve estar acompanhado da embalagem original e acessórios.",
            movimentacao_estoque: "Este documento comprova a movimentação física de itens no estoque da loja e serve para simples conferência.",
            lista_compras: "Esta lista foi gerada automaticamente com base nos níveis de estoque mínimo configurados no sistema."
        };
        return terms[type] || "O cliente declara estar ciente das condições descritas.";
    }

    private static getOSInputTemplate(os: any, options: PrintOptions) {
        const isCompact = options.model === 'compact';
        const gridClass = isCompact ? 'block' : 'grid';

        return `
            <div class="section">
                <div class="section-title">Dados do Cliente</div>
                <div class="${gridClass}">
                    <div class="field">
                        <div class="field-label">Cliente</div>
                        <div class="field-value">${os.client?.name || 'Não informado'}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">WhatsApp / Telefone</div>
                        <div class="field-value">${os.client?.phone || 'Não informado'}</div>
                    </div>
                </div>
                ${!isCompact ? `
                <div class="grid">
                    <div class="field">
                        <div class="field-label">CPF / CNPJ</div>
                        <div class="field-value">${os.client?.cpfCnpj || os.client?.cpf || '---'}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">Endereço</div>
                        <div class="field-value">${os.client?.street ? os.client.street + (os.client.number ? ', ' + os.client.number : '') + (os.client.complement ? ' ' + os.client.complement : '') + (os.client.neighborhood || os.client.city ? ' - ' + (os.client.neighborhood || '') + (os.client.city ? ', ' + os.client.city : '') : '') : '---'}</div>
                    </div>
                </div>
                ` : ''}
            </div>

            <div class="section">
                <div class="section-title">Dados do Equipamento</div>
                <div class="${gridClass}">
                    <div class="field">
                        <div class="field-label">Marca / Modelo</div>
                        <div class="field-value">${os.deviceBrand} ${os.deviceModel}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">IMEI / Número de Série</div>
                        <div class="field-value">${os.deviceImei || 'N/A'}</div>
                    </div>
                </div>
                <div class="${gridClass}" style="margin-top: 8px;">
                    <div class="field">
                        <div class="field-label">Senha / Padrão</div>
                        <div class="field-value">${os.devicePassword ? 'Sim' : 'Não informada'}</div>
                    </div>
                    ${!isCompact ? `
                    <div class="field">
                        <div class="field-label">Condições do Aparelho</div>
                        <div class="field-value">${os.deviceCondition || '---'}</div>
                    </div>
                    ` : ''}
                </div>

                <div style="margin-top:12px; border-top: 1px solid #eee; padding-top: 8px;">
                    <div class="field-label">Defeito Relatado</div>
                    <div class="field-value" style="font-weight: 700; font-size: 14px;">${os.reportedIssue || 'Não informado'}</div>
                </div>
            </div>

            ${os.checklist && !isCompact ? `
            <div class="section">
                <div class="section-title">Checklist de Entrada</div>
                <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px;">
                    ${(Array.isArray(os.checklist) ? os.checklist : JSON.parse(os.checklist || '[]')).map((entry: any) => `
                        <div style="font-size: 9px; display: flex; align-items: center; gap: 4px;">
                            <div style="width: 10px; height: 10px; border: 1px solid #000; display: flex; align-items: center; justify-content: center; font-size: 8px;">
                                ${entry.status === 'ok' ? '✓' : entry.status === 'nok' ? '✗' : '-'}
                            </div>
                            <span style="text-transform: capitalize;">${entry.item.replace(/([A-Z])/g, ' $1')}</span>
                        </div>
                    `).join('')}
                </div>
            </div>
            ` : ''}
        `;
    }

    private static getWarrantyTemplate(os: any, options: PrintOptions) {
        const laborCost = Number(os.laborCost || 0);
        const partsCost = Number(os.partsCost || 0);
        const total = laborCost + partsCost;
        const isCompact = options.model === 'compact';
        const gridClass = isCompact ? 'block' : 'grid';

        return `
            <div class="section">
                <div class="section-title">Detalhes da O.S Finalizada</div>
                <div class="${gridClass}">
                    <div class="field">
                        <div class="field-label">Equipamento</div>
                        <div class="field-value">${os.deviceBrand} ${os.deviceModel}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">IMEI/Serial</div>
                        <div class="field-value">${os.deviceImei || '---'}</div>
                    </div>
                </div>
            </div>

            <div class="section">
                <div class="section-title">Serviços e Garantia</div>
                <table>
                    <thead>
                        <tr>
                            <th>Descrição</th>
                            <th style="text-align:right">Garantia</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>Mão de Obra Técnica</td>
                            <td style="text-align:right">90 Dias</td>
                        </tr>
                        ${Number(os.partsCost) > 0 ? `
                        <tr>
                            <td>Componentes Substituídos</td>
                            <td style="text-align:right">90 Dias</td>
                        </tr>
                        ` : ''}
                    </tbody>
                </table>
                
                <div class="totals">
                    <div class="total-row grand-total">
                        <div>TOTAL:</div>
                        <div>${(total / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
                    </div>
                </div>
            </div>
        `;
    }

    private static getPDVTemplate(sale: any, options: PrintOptions) {
        const netAmount = Number(sale.netAmount || 0);
        const isCompact = options.model === 'compact';

        return `
            <div class="section">
                <div class="section-title">Dados da Venda</div>
                <div class="grid">
                    <div class="field">
                        <div class="field-label">Cliente</div>
                        <div class="field-value">${sale.client?.name || 'Consumidor Final'}</div>
                    </div>
                </div>
            </div>

            <table>
                <thead>
                    <tr>
                        <th>Produto</th>
                        <th style="text-align:center">Qtd</th>
                        <th style="text-align:right">Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${(sale.items || []).map((item: any) => `
                        <tr>
                            <td>${item.name || item.product?.name || 'Item'}</td>
                            <td style="text-align:center">${item.quantity}</td>
                            <td style="text-align:right">${(Number(item.total) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>

            <div class="totals">
                <div class="total-row grand-total">
                    <span>TOTAL:</span>
                    <span>${(netAmount / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                </div>
            </div>
        `;
    }

    private static getDeviceSaleTemplate(data: any, options: PrintOptions) {
        const isCompact = options.model === 'compact';
        const gridClass = isCompact ? 'block' : 'grid';

        return `
            <div class="section">
                <div class="section-title">Dados do Aparelho Vendido</div>
                <div class="${gridClass}">
                    <div class="field">
                        <div class="field-label">Marca / Modelo</div>
                        <div class="field-value">${data.brand || '---'} ${data.model || '---'}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">IMEI / Serial</div>
                        <div class="field-value">${data.imei || data.serial || '---'}</div>
                    </div>
                </div>
                <div class="${gridClass}" style="margin-top:8px">
                    <div class="field">
                        <div class="field-label">Condição</div>
                        <div class="field-value">${data.condition || 'Novo'}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">Garantia</div>
                        <div class="field-value">${data.warrantyDays || '90'} Dias</div>
                    </div>
                </div>
            </div>

            <div class="terms">
                <strong>GARANTIA:</strong> A garantia cobre defeitos de fabricação por ${data.warrantyDays || '90'} dias. 
                Válida apenas com este comprovante e selos intactos.
            </div>
        `;
    }

    private static getPurchaseTermTemplate(data: any, options: PrintOptions) {
        const isCompact = options.model === 'compact';
        const gridClass = isCompact ? 'block' : 'grid';

        return `
            <div class="section">
                <div class="section-title">Dados do Equipamento Comprado</div>
                <div class="${gridClass}">
                    <div class="field">
                        <div class="field-label">Marca / Modelo</div>
                        <div class="field-value">${data.brand || '---'} ${data.model || '---'}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">IMEI Principal</div>
                        <div class="field-value">${data.imei || '---'}</div>
                    </div>
                </div>
            </div>

            <div class="terms">
                O vendedor declara sob as penas da lei que o equipamento acima descrito é de sua legítima propriedade e 
                está livre de restrições legais.
            </div>
        `;
    }

    private static getQuoteTemplate(os: any, options: PrintOptions) {
        const laborCost = Number(os.laborCost || 0);
        const partsCost = Number(os.partsCost || 0);
        const total = laborCost + partsCost;

        return `
            <div class="section">
                <div class="section-title">Orçamento Estimado</div>
                <div class="field">
                    <div class="field-label">Equipamento</div>
                    <div class="field-value">${os.deviceBrand} ${os.deviceModel}</div>
                </div>
                <table>
                    <thead>
                        <tr>
                            <th>Descrição</th>
                            <th style="text-align:right">Valor</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>Mão de Obra Técnica</td>
                            <td style="text-align:right">${(laborCost / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                        </tr>
                        ${partsCost > 0 ? `
                        <tr>
                            <td>Peças Sugeridas</td>
                            <td style="text-align:right">${(partsCost / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                        </tr>
                        ` : ''}
                    </tbody>
                </table>
                <div class="totals">
                    <div class="total-row grand-total">
                        <div>TOTAL ESTIMADO:</div>
                        <div>${(total / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
                    </div>
                </div>
            </div>
        `;
    }

    private static getDeliveryTemplate(os: any, options: PrintOptions) {
        return `
            <div class="section">
                <div class="section-title">Protocolo de Entrega</div>
                <div class="grid">
                    <div class="field">
                        <div class="field-label">O.S.</div>
                        <div class="field-value">#${os.osNumber || os.id}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">Equipamento</div>
                        <div class="field-value">${os.deviceBrand} ${os.deviceModel}</div>
                    </div>
                </div>
            </div>

            <div class="terms">
                Declaro ter recebido o equipamento em perfeitas condições, testado e aprovado.
            </div>
        `;
    }

    private static getExchangeTermTemplate(data: any, options: PrintOptions) {
        return `
            <div class="section">
                <div class="section-title">Termo de Troca / Devolução</div>
                <div class="terms">
                    Troca permitida apenas para produtos com defeito de fabricação. 
                    O produto deve estar acompanhado da embalagem original e acessórios.
                </div>
            </div>
        `;
    }

    private static getMovementTemplate(data: any, options: PrintOptions) {
        const moveType = data.type === 'ENTRY' ? 'Entrada' : 'Saída';
        return `
            <div class="section">
                <div class="section-title">Movimentação de Estoque</div>
                <div class="field">
                    <div class="field-label">Tipo / Produto</div>
                    <div class="field-value">${moveType}: ${data.product?.name || '---'}</div>
                </div>
                <div class="field" style="margin-top:8px">
                    <div class="field-label">Quantidade</div>
                    <div class="field-value" style="font-size: 16px; font-weight: 800;">
                        ${data.quantity > 0 ? '+' : ''}${data.quantity}
                    </div>
                </div>
                <div class="field" style="margin-top:8px">
                    <div class="field-label">Responsável</div>
                    <div class="field-value">${data.operator?.name || data.operatorName || '---'}</div>
                </div>
            </div>
        `;
    }

    private static getShoppingListTemplate(data: any, options: PrintOptions) {
        return `
            <div class="section">
                <div class="section-title">Lista de Reposição</div>
                <table>
                    <thead>
                        <tr>
                            <th>Produto</th>
                            <th style="text-align:right">Custo</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${(data.products || []).map((p: any) => `
                            <tr>
                                <td>${p.name} (Saldo: ${p.stock})</td>
                                <td style="text-align:right">${(p.costPrice / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    private static getClosingTemplate(data: any, options: PrintOptions) {
        // FIX: getClosingEmployeeData spreads employee properties directly into data (no {employee: {...}} wrapper)
        const employee = data;
        const commissions = employee.commissions || [];
        const baseSalary = Number(employee.baseSalary || 0);
        const totalCommissions = Number(employee.totalCommissions || 0);
        const totalAmount = Number(employee.totalAmount || 0);
        
        return `
            <div class="section">
                <div class="section-title">Dados do Colaborador</div>
                <div class="grid">
                    <div class="field">
                        <div class="field-label">Nome</div>
                        <div class="field-value">${employee.name || '—'}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">Cargo</div>
                        <div class="field-value">${employee.role || '—'}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">Período</div>
                        <div class="field-value">${employee.formattedMonth || '—'}</div>
                    </div>
                    <div class="field">
                        <div class="field-label">Loja</div>
                        <div class="field-value">${employee.store?.name || '—'}</div>
                    </div>
                </div>
            </div>
            
            <div class="section">
                <div class="section-title">Composição Salarial</div>
                <table>
                    <thead>
                        <tr>
                            <th>Descrição</th>
                            <th style="text-align:right">Valor</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>Salário Base</td>
                            <td style="text-align:right">${(baseSalary / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                        </tr>
                        <tr>
                            <td>Total Comissões</td>
                            <td style="text-align:right">${(totalCommissions / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                        </tr>
                        <tr style="font-weight: bold; background: #f5f5f5;">
                            <td>Total a Receber</td>
                            <td style="text-align:right">${(totalAmount / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
            
            ${commissions.length > 0 ? `
            <div class="section">
                <div class="section-title">Detalhamento de Comissões</div>
                <table>
                    <thead>
                        <tr>
                            <th>Data</th>
                            <th>Descrição</th>
                            <th style="text-align:right">Valor</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${commissions.map((c: any) => `
                            <tr>
                                <td>${new Date(c.createdAt).toLocaleDateString('pt-BR')}</td>
                                <td>${c.description || 'Comissão'}</td>
                                <td style="text-align:right">${((c.amount || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
            ` : ''}
        `;
    }

    /**
     * Constrói a URL para o QR Code based on document type
     */
    private static buildQRCodeUrl(docType: string, publicToken: string): string {
        const baseUrl = process.env.PORTAL_URL || 'https://portal.gamaos.com.br';
        
        // Map document types to portal routes
        const routes: Record<string, string> = {
            os_entrada: '/os',
            os_garantia: '/garantia',
            garantia: '/garantia',
            venda_pdv: '/venda',
            venda_aparelho: '/venda',
            orcamento: '/orcamento',
            os_orcamento: '/orcamento',
            termo_compra: '/aparelho',
            termo_troca: '/troca',
            movimentacao_estoque: '/estoque',
            lista_compras: '/compras',
            entrega_os: '/entrega'
        };
        
        const route = routes[docType] || '/doc';
        return `${baseUrl}${route}/${publicToken}`;
    }
}

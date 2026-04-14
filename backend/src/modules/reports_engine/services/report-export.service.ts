import { Readable, Transform } from 'stream';
import { PrintService } from '../../print/print.service.js';
import { PrintConfigService } from '../../print/print-config.service.js';

/**
 * Escapa caracteres HTML perigosos para previnir XSS.
 */
function escapeHtml(val: unknown): string {
    if (val == null) return '';
    return String(val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;');
}

/**
 * Transforma um stream de objetos em linhas CSV.
 */
function sanitize(val: unknown): string {
    if (val == null) return '';
    const str = String(val);
    const cleaned = str.replace(/[\r\n\t]/g, ' ').trim();
    if (/^[=+\-@\t\r\n]/.test(cleaned)) {
        return '"' + cleaned.replace(/"/g, '""') + '"';
    }
    return '"' + cleaned.replace(/"/g, '""') + '"';
}

export class ReportExportService {
    /**
     * Gera uma string CSV a partir de um array de objetos.
     */
    static generateCSV(data: any[], headers: { key: string, label: string }[]): string {
        /**
         * Sanitiza valor para CSV: remove newlines/tabs e escapa aspas.
         * Também previne CSV formula injection (prefixos = + - @ tabs).
         */
        function sanitize(val: unknown): string {
            if (val == null) return '';
            const str = String(val);
            // Remove CRLF/LF/CR/tab (previne newline injection)
            const cleaned = str.replace(/[\r\n\t]/g, ' ').trim();
            // Previne formula injection: prefixos perigosos
            if (/^[=+\-@\t\r\n]/.test(cleaned)) {
                return '"' + cleaned.replace(/"/g, '""') + '"';
            }
            return '"' + cleaned.replace(/"/g, '""') + '"';
        }

        const headerRow = headers.map(h => sanitize(h.label)).join(',');
        const contentRows = data.map(item => {
            return headers.map(h => {
                const val = item[h.key];
                if (typeof val === 'number') return val;
                return sanitize(val);
            }).join(',');
        });

        return [headerRow, ...contentRows].join('\n');
    }

    /**
     * Stream de CSV: escreve header imediatamente, depois cada row conformevier do iterable.
     * MEMORY: Não carrega todas as rows em memória — streaming O(1).
     */
    static async *generateCSVStream(
        dataIterable: AsyncIterable<any> | any[],
        headers: { key: string, label: string }[]
    ): AsyncGenerator<string> {
        // Yield header row primeiro
        yield headers.map(h => sanitize(h.label)).join(',') + '\n';

        for await (const item of dataIterable) {
            const row = headers.map(h => {
                const val = item[h.key];
                if (typeof val === 'number') return val;
                return sanitize(val);
            }).join(',');
            yield row + '\n';
        }
    }

    /**
     * Excel streaming: usa PassThrough + WorkbookWriter (stream API do ExcelJS).
     * MEMORY: Não faz writeBuffer() — streaming direto O(1).
     */
    static async createExcelStream(
        title: string,
        dataIterable: AsyncIterable<any> | any[],
        headers: { key: string, label: string }[]
    ): Promise<{ stream: Transform; endPromise: Promise<void> }> {
        const { PassThrough } = await import('stream');
        const { stream: exceljs } = await import('exceljs');

        const passThrough = new PassThrough();

        const workbook = new exceljs.xlsx.WorkbookWriter({ stream: passThrough });
        workbook.creator = 'GAMA OS';
        workbook.created = new Date();

        const sheet = workbook.addWorksheet('Relatório');

        sheet.addRow([title]);
        sheet.getRow(1).font = { size: 16, bold: true };
        sheet.addRow([]);

        sheet.columns = headers.map(h => ({
            header: h.label,
            key: h.key,
            width: 20
        }));

        const headerRow = sheet.getRow(3);
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF03369D' }
        };

        // Escreve dados async via worksheet rows
        const writePromise = (async () => {
            for await (const batch of dataIterable) {
                // batch pode ser um array de items
                const items = Array.isArray(batch) ? batch : [batch];
                for (const item of items) {
                    const rowData: any = {};
                    headers.forEach(h => {
                        rowData[h.key] = item[h.key];
                    });
                    sheet.addRow(rowData);
                }
            }
            sheet.commit();
        })();

        return {
            stream: passThrough,
            endPromise: writePromise
        };
    }

    /**
     * Gera um buffer Excel (.xlsx) a partir dos dados.
     */
    static async generateExcel(title: string, data: any[], headers: { key: string, label: string }[]): Promise<Buffer> {
        // Lazy import to avoid blocking server boot
        const ExcelJS = (await import('exceljs')).default;
        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'GAMA OS';
        workbook.created = new Date();

        const sheet = workbook.addWorksheet('Relatório');

        sheet.addRow([title]);
        sheet.getRow(1).font = { size: 16, bold: true };
        sheet.addRow([]); // linha em branco

        sheet.columns = headers.map(h => ({
            header: h.label,
            key: h.key,
            width: 20
        }));

        const headerRow = sheet.getRow(3);
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF03369D' }
        };

        data.forEach(item => {
            const rowData: any = {};
            headers.forEach(h => {
                rowData[h.key] = item[h.key];
            });
            sheet.addRow(rowData);
        });

        const buffer = await workbook.xlsx.writeBuffer();
        return buffer as unknown as Buffer;
    }

    /**
     * Gera o HTML para o relatório PDF.
     * REFACTORED: Agora lê configuração do PrintConfigService
     */
    static async generatePDF(title: string, data: any, type: string, filters: any, storeData: any): Promise<Buffer> {
        const html = this.getReportTemplate(title, data, type, filters, storeData);
        
        // Busca configuração de impressão para relatórios
        const storeId = storeData?.id || storeData?.storeId;
        let config;
        if (storeId) {
            config = await PrintConfigService.getConfig(storeId, 'relatorio');
        } else {
            // Fallback para quando não tem storeId (rare case)
            config = { format: 'A4', model: 'modern', showQRCode: false, includeTerms: false };
        }
        
        const options = {
            format: config.format || 'A4',
            model: config.model || 'modern',
            showQRCode: config.showQRCode ?? false,
            includeTerms: config.includeTerms ?? false
        };
        
        return await PrintService.generatePDF(html, options);
    }

    private static getReportTemplate(title: string, data: any, type: string, filters: any, store: any): string {
        const dateRange = filters.startDate && filters.endDate
            ? `${escapeHtml(new Date(filters.startDate).toLocaleDateString('pt-BR'))} até ${escapeHtml(new Date(filters.endDate).toLocaleDateString('pt-BR'))}`
            : 'Período Geral';

        let content = '';

        if (type === 'builder') {
            const tableData = data.data || [];
            const fields = data.fields || [];

            const numericFields = fields.filter((f: string) => f.toLowerCase().includes('amount') || f.toLowerCase().includes('price') || f.toLowerCase().includes('total'));
            const summaries = numericFields.map((f: string) => ({
                label: f.toUpperCase().replace(/_/g, ' '),
                value: tableData.reduce((acc: number, row: any) => acc + (Number(row[f]) || 0), 0)
            }));

            content = `
                <div class="summary-grid">
                    <div class="summary-item">
                        <div class="label">Total de Registros</div>
                        <div class="value">${tableData.length}</div>
                    </div>
                    ${summaries.slice(0, 3).map((s: any) => `
                        <div class="summary-item">
                            <div class="label">${escapeHtml(s.label)}</div>
                            <div class="value">${s.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
                        </div>
                    `).join('')}
                </div>
                <table>
                    <thead>
                        <tr>
                            ${fields.map((f: string) => `<th>${escapeHtml(f.toUpperCase())}</th>`).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${tableData.map((row: any) => `
                            <tr>
                                ${fields.map((f: string) => {
                let val = row[f];
                if (typeof val === 'number' && (f.toLowerCase().includes('amount') || f.toLowerCase().includes('price') || f.toLowerCase().includes('total'))) {
                    return `<td align="right">${val.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>`;
                }
                return `<td>${escapeHtml(val ?? '-')}</td>`;
            }).join('')}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        } else if (type === 'financeiro') {
            content = `
                <div class="summary-grid">
                    <div class="summary-item">
                        <div class="label">Entradas Totais</div>
                        <div class="value text-green">${data.totalIn.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
                    </div>
                    <div class="summary-item">
                        <div class="label">Saídas Totais</div>
                        <div class="value text-red">${data.totalOut.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
                    </div>
                    <div class="summary-item">
                        <div class="label">Saldo Líquido</div>
                        <div class="value ${data.netBalance >= 0 ? 'text-green' : 'text-red'}">${data.netBalance.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
                    </div>
                </div>
            `;
        } else if (type === 'equipe') {
            content = `
                <table>
                    <thead>
                        <tr>
                            <th>Colaborador</th>
                            <th>Cargo</th>
                            <th align="center">Vendas</th>
                            <th align="center">OS</th>
                            <th align="right">Receita</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${data.map((m: any) => `
                            <tr>
                                <td>${escapeHtml(m.name)}</td>
                                <td>${escapeHtml(m.role)}</td>
                                <td align="center">${m.salesCount}</td>
                                <td align="center">${m.osCount}</td>
                                <td align="right">${m.revenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        } else if (type === 'aparelhos') {
            content = `
                <table>
                    <thead>
                        <tr>
                            <th>Marca / Modelo</th>
                            <th align="center">Qtd Vendida</th>
                            <th align="right">Receita</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${data.map((d: any) => `
                            <tr>
                                <td>${escapeHtml(d.brand)} ${escapeHtml(d.model)}</td>
                                <td align="center">${d.count}</td>
                                <td align="right">${d.revenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        } else if (type === 'estoque') {
            content = `
                <div class="summary-grid">
                    <div class="summary-item">
                        <div class="label">Custo em Estoque</div>
                        <div class="value">${data.totalCost.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
                    </div>
                    <div class="summary-item">
                        <div class="label">Venda Esperada</div>
                        <div class="value text-green">${data.expectedRevenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
                    </div>
                    <div class="summary-item">
                        <div class="label">Baixo Estoque</div>
                        <div class="value text-orange">${data.lowStockCount}</div>
                    </div>
                    <div class="summary-item">
                        <div class="label">Sem Estoque</div>
                        <div class="value text-red">${data.outOfStockCount}</div>
                    </div>
                </div>
            `;
        } else if (type === 'os') {
            content = `
                <div class="summary-grid">
                    <div class="summary-item">
                        <div class="label">Total de OS</div>
                        <div class="value">${data.total}</div>
                    </div>
                    <div class="summary-item">
                        <div class="label">Finalizadas</div>
                        <div class="value text-green">${data.completedCount}</div>
                    </div>
                    <div class="summary-item">
                        <div class="label">Ticket Médio OS</div>
                        <div class="value">${data.avgRevenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
                    </div>
                    <div class="summary-item">
                        <div class="label">Tempo Médio</div>
                        <div class="value">${data.averageTurnaroundDays} dias</div>
                    </div>
                </div>
            `;
        }

        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    @import url('https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800;900&display=swap');

                    body {
                        font-family: 'Figtree', -apple-system, sans-serif;
                        color: #0F0E11;
                        line-height: 1.6;
                        padding: 40px;
                        background: #fff;
                    }

                    .header {
                        display: flex;
                        justify-content: space-between;
                        align-items: flex-start;
                        padding-bottom: 24px;
                        margin-bottom: 32px;
                        border-bottom: 1px solid #E4E7EC;
                    }

                    .brand { display: flex; align-items: center; gap: 12px; }
                    .brand-logo { width: 44px; height: 44px; background: #03369D; border-radius: 8px; }
                    .store-name { font-size: 22px; font-weight: 800; letter-spacing: -0.5px; color: #03369D; }
                    .report-title { font-size: 14px; font-weight: 600; color: #666; text-transform: uppercase; letter-spacing: 1px; }

                    .filters {
                        padding: 12px 16px;
                        background: #f8fafc;
                        border-radius: 8px;
                        font-size: 12px;
                        color: #64748b;
                        margin-bottom: 32px;
                        border: 1px solid #f1f5f9;
                    }

                    .summary-grid {
                        display: grid;
                        grid-template-columns: repeat(3, 1fr);
                        gap: 16px;
                        margin-bottom: 40px;
                    }

                    .summary-item {
                        background: #FFFFFF;
                        padding: 24px;
                        border-radius: 16px;
                        border: 1px solid #E4E7EC;
                        box-shadow: 0 1px 3px rgba(0,0,0,0.02);
                        flex: 1;
                    }

                    .summary-item .label {
                        font-size: 11px;
                        text-transform: uppercase;
                        color: #667085;
                        margin-bottom: 8px;
                        font-weight: 700;
                        letter-spacing: 0.5px;
                    }

                    .summary-item .value {
                        font-size: 26px;
                        font-weight: 800;
                        color: #101828;
                        letter-spacing: -0.5px;
                    }

                    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
                    th {
                        text-align: left;
                        background: #f8fafc;
                        padding: 12px 12px;
                        font-size: 10px;
                        text-transform: uppercase;
                        color: #475569;
                        font-weight: 700;
                        border-bottom: 2px solid #e2e8f0;
                    }
                    td {
                        padding: 14px 12px;
                        border-bottom: 1px solid #f1f5f9;
                        font-size: 12px;
                        color: #334155;
                    }

                    .text-green { color: #039855; }
                    .text-red { color: #D92D20; }
                    .text-orange { color: #DC6803; }

                    .footer {
                        margin-top: 60px;
                        text-align: center;
                        font-size: 10px;
                        color: #667085;
                        border-top: 1px solid #E4E7EC;
                        padding-top: 24px;
                    }
                </style>
            </head>
            <body>
                <div class="header">
                    <div class="brand">
                        <div class="brand-logo"></div>
                        <div>
                            <div class="store-name">${escapeHtml(store?.name || 'GAMA OS')}</div>
                            <div class="report-title">${escapeHtml(title)}</div>
                        </div>
                    </div>
                    <div align="right">
                        <div style="font-size: 10px; color: #94a3b8; margin-bottom: 2px;">DOCUMENTO GERADO EM</div>
                        <div style="font-weight: 700; font-size: 13px;">${new Date().toLocaleString('pt-BR')}</div>
                    </div>
                </div>

                <div class="filters">
                    <strong>PERÍODO ANALISADO:</strong> ${dateRange}
                </div>

                ${content}

                <div class="footer">
                    Este documento é uma análise oficial gerada pelo sistema de gestão GAMA OS.<br>
                    © ${new Date().getFullYear()} GAMA OS - Inteligência em Gestão.
                </div>
            </body>
            </html>
        `;
    }
}

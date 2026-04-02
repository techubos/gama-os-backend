import { Worker, Job } from 'bullmq';
import { connection, QUEUE_NAME, JobType } from '../constants.js';
import { logger } from '../../config/logger.js';
import { ReportExportService } from '../../modules/reports_engine/services/report-export.service.js';
import fs from 'fs/promises';
import path from 'path';

export const reportsWorker = new Worker(
    QUEUE_NAME,
    async (job: Job) => {
        if (job.name === JobType.REPORT_GENERATION) {
            const { type, format, title, data, filters, storeData, headers } = job.data;
            logger.info(`📄 Generating background report: ${title} (${format})`);

            try {
                let buffer: Buffer;

                if (format === 'pdf') {
                    buffer = await ReportExportService.generatePDF(title, data, type, filters, storeData);
                } else if (format === 'xlsx') {
                    buffer = await ReportExportService.generateExcel(title, data, headers);
                } else if (format === 'csv') {
                    const csv = ReportExportService.generateCSV(data, headers);
                    buffer = Buffer.from(csv);
                } else {
                    throw new Error(`Unsupported format: ${format}`);
                }

                const exportsDir = path.resolve(process.cwd(), 'exports');
                await fs.mkdir(exportsDir, { recursive: true });

                const fileName = `report_${job.id}_${Date.now()}.${format}`;
                const filePath = path.join(exportsDir, fileName);

                await fs.writeFile(filePath, buffer);

                logger.info(`✅ Report generated and saved: ${filePath}`);

                return { fileName, filePath };
            } catch (error: any) {
                logger.error('❌ Report Job Failed', { error: error.message });
                throw error;
            }
        }
    },
    {
        // @ts-ignore
        connection
    }
);

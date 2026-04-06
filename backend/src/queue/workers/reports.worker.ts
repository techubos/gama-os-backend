import { Worker, Job } from 'bullmq';
import Redis from 'ioredis';
import { logger } from '../../config/logger.js';
import { ReportExportService } from '../../modules/reports_engine/services/report-export.service.js';
import { env } from '../../config/env.js';
import path from 'path';

// BullMQ requires maxRetriesPerRequest: null
const bullMqRedisOptions = {
    maxRetriesPerRequest: null,
    connectTimeout: 10000,
    retryStrategy(times: number) {
        const delay = Math.min(times * 50, 2000);
        return delay;
    },
    enableReadyCheck: true,
};

// Dedicated connection for BullMQ worker
const workerConnection = new Redis(env.REDIS_URL || 'redis://localhost:6379', bullMqRedisOptions);

export const reportsWorker = new Worker(
    'reports',
    async (job: Job) => {
        if (job.name === 'report-generation') {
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

                // For distributed deployments, upload to S3 instead of local filesystem
                // Local fallback for single-instance deployments
                const useS3 = !!(env.S3_BUCKET && env.S3_REGION);
                let uploadUrl: string;

                if (useS3) {
                    // @ts-ignore - S3 types optional, only used when S3_BUCKET is configured
                    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
                    const s3 = new S3Client({ region: env.S3_REGION });
                    const fileName = `reports/report_${job.id}_${Date.now()}.${format}`;

                    await s3.send(new PutObjectCommand({
                        Bucket: env.S3_BUCKET,
                        Key: fileName,
                        Body: buffer,
                        ContentType: format === 'pdf' ? 'application/pdf' : format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv',
                    }));

                    uploadUrl = `https://${env.S3_BUCKET}.s3.${env.S3_REGION}.amazonaws.com/${fileName}`;
                    logger.info(`✅ Report uploaded to S3: ${uploadUrl}`);
                } else {
                    // Local filesystem fallback (single instance only)
                    const exportsDir = path.resolve(process.cwd(), 'exports');
                    const { mkdir } = await import('fs/promises');
                    await mkdir(exportsDir, { recursive: true });

                    const fileName = `report_${job.id}_${Date.now()}.${format}`;
                    const filePath = path.join(exportsDir, fileName);
                    const { writeFile } = await import('fs/promises');
                    await writeFile(filePath, buffer);

                    uploadUrl = `/exports/${fileName}`;
                    logger.info(`✅ Report generated and saved locally: ${filePath}`);
                }

                return { fileName: `report_${job.id}.${format}`, url: uploadUrl };
            } catch (error: any) {
                logger.error('❌ Report Job Failed', { error: error.message });
                throw error;
            }
        }
    },
    {
        connection: workerConnection,
        concurrency: 5,  // PERFORMANCE FIX: Limit concurrent jobs to prevent blocking
        removeOnFail: { count: 5 } // Move to dead letter after 5 failures
    }
);

import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

console.log('[DEBUG] Loading environment from:', path.resolve(process.cwd(), '.env'));

export const env = {
    NODE_ENV: process.env.NODE_ENV || 'development',
    PORT: parseInt(process.env.PORT || '3001', 10),
    DATABASE_URL: process.env.DATABASE_URL || '',
    REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
    JWT_SECRET: process.env.JWT_SECRET || '',
    JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || '',
    JWT_ACCESS_EXPIRY: process.env.JWT_ACCESS_EXPIRY || '15m',
    // JWT refresh expira em 7 dias para combinar com cookie maxAge de 7 dias
    JWT_REFRESH_EXPIRY: process.env.JWT_REFRESH_EXPIRY || '7d',
    CORS_ORIGINS: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:3000'],
    BCRYPT_ROUNDS: parseInt(process.env.BCRYPT_ROUNDS || '12', 10),
    LOG_LEVEL: process.env.LOG_LEVEL || 'info',
    FORCE_SECURE_COOKIES: process.env.FORCE_SECURE_COOKIES === 'true',
    SENTRY_DSN: process.env.SENTRY_DSN || '',
    PUBLIC_WEB_URL: process.env.PUBLIC_WEB_URL || 'http://localhost:3000',
    // Email Provider: 'console' (default, logs to console) or 'resend' (sends real emails)
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER || 'console',
    // Resend Email
    RESEND_API_KEY: process.env.RESEND_API_KEY || '',
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL || 'noreply@gamaos.com.br',
    // Asaas Payment Gateway
    ASAAS_API_KEY: process.env.ASAAS_API_KEY || '',
    ASAAS_WEBHOOK_TOKEN: process.env.ASAAS_WEBHOOK_TOKEN || '',
    // S3 Configuration for distributed deployments
    S3_BUCKET: process.env.S3_BUCKET || '',
    S3_REGION: process.env.S3_REGION || '',
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID || '',
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY || '',
    // Public API URL for distributed health checks
    PUBLIC_API_URL: process.env.PUBLIC_API_URL || '',
} as const;

// Validação de variáveis obrigatórias
const requiredEnvVars = ['DATABASE_URL', 'JWT_SECRET', 'JWT_REFRESH_SECRET'] as const;

for (const varName of requiredEnvVars) {
    if (!env[varName]) {
        throw new Error(`Missing required environment variable: ${varName}`);
    }
}

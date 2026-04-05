// app.ts - GAMA OS Application
// Usa imports dinâmicos para evitar ciclos ESM que causavam deadlock na inicialização
import express, { Express } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'fs';
import path from 'path';

// Importações de configuração (seguras, sem dependências circulares)
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { prisma } from './config/database.js';
import { redis } from './config/redis.js';

// Middleware
import { errorHandler } from './middleware/error-handler.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { requestLogger } from './middleware/request-logger.js';
import { authenticate as _authMiddleware } from './middleware/auth.js';
import { injectTenant as _tenantMiddleware } from './middleware/tenant.js';
import { globalRbacMiddleware } from './middleware/global-rbac.js';
import { trialGuard } from './middleware/trial-guard.js';
import { authLimiter, publicLimiter, apiLimiter, adminLimiter } from './middleware/rate-limit.js';
import { metricsMiddleware, metricsHandler } from './monitoring/metrics.js';
import { monitorMiddleware } from './system/monitor.service.js';
import { systemRoutes } from './system/system.routes.js';

// Controllers para rotas públicas
import { QuoteController } from './modules/quotes/quote.controller.js';
import { WarrantyController } from './modules/warranty_engine/warranty.controller.js';
import { ServiceOrderController } from './modules/service-orders/service-order.controller.js';

// Ensure logs directory exists
if (!fs.existsSync('logs')) {
    fs.mkdirSync('logs');
}

const app = express();

// ============================
// CORS & PREFLIGHT (CRITICAL: MUST BE FIRST)
// ============================
const corsOptions: cors.CorsOptions = {
    origin: (origin, callback) => {
        // Enforce logging for the auditoria maxima
        console.log(`[DEBUG] CORS Request from origin: ${origin}`);
        if (!origin || env.CORS_ORIGINS.includes(origin) || env.NODE_ENV === 'development') {
            callback(null, true);
        } else {
            console.warn(`[WARN] CORS Blocked for origin: ${origin}`);
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id', 'X-Request-Id'],
};

logger.info(`Whitelisting CORS origins: ${env.CORS_ORIGINS.join(', ')}`);
app.use(cors(corsOptions));
app.options('*', cors(corsOptions) as any);

// ============================
// MONITORING (Prometheus & System Brain)
// ============================
app.get('/metrics', (req, res, next) => {
    const metricsToken = process.env.METRICS_TOKEN;
    if (!metricsToken) {
        return res.status(403).send('Forbidden: METRICS_TOKEN not configured');
    }
    if (req.headers.authorization !== `Bearer ${metricsToken}`) {
        return res.status(403).send('Forbidden');
    }
    next();
}, metricsHandler);
app.use(metricsMiddleware);
app.use(monitorMiddleware);

// ============================
// SECURITY HEADERS (obrigatórios)
// ============================
app.use(helmet({
    contentSecurityPolicy: env.NODE_ENV === 'production' ? undefined : false,
    crossOriginEmbedderPolicy: false,
}));

// Headers de segurança adicionais (conforme master prompt)
app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=()');
    if (env.NODE_ENV === 'production') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
});

// ============================
// BODY PARSING
// ============================
// BODY PARSING
// ============================
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// SECURITY FIX: Removed public static file serving
// Files now served via authenticated routes below (retrocompat with URLs saved in DB)
// See upload.routes.ts for individual /api/upload/file/:type/:filename endpoint

// ============================
// RETROCOMPAT: Authenticated serving for /uploads/* paths
// URLs saved in DB look like /uploads/os-photos/filename.jpg
// We serve them here with auth check — no public static exposure
// ============================
app.get('/uploads/:type/:filename', _authMiddleware as any, _tenantMiddleware as any, (req, res, next) => {
    try {
        const type = req.params.type as string;
        const filename = req.params.filename as string;

        // Validate allowed types
        if (!['os-photos', 'generic', 'device-photos'].includes(type)) {
            return res.status(404).json({ success: false, error: 'Not found' });
        }

        // Sanitize filename — prevent path traversal
        if (!filename || !/^[a-zA-Z0-9\-_\.]+$/.test(filename)) {
            return res.status(400).json({ success: false, error: 'Invalid filename' });
        }

        const filePath = path.resolve(process.cwd(), 'uploads', type, filename);

        if (!fs.existsSync(filePath)) {
            return res.status(404).json({ success: false, error: 'File not found' });
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentTypes: Record<string, string> = {
            '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
            '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf',
            '.heic': 'image/heic', '.heif': 'image/heif',
        };
        res.setHeader('Content-Type', contentTypes[ext] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'private, max-age=3600');
        fs.createReadStream(filePath).pipe(res);
    } catch (error) {
        next(error);
    }
});

// ============================
// REQUEST TRACING & LOGGING
// ============================
app.use(requestIdMiddleware);
app.use(requestLogger);

// ============================
// RATE LIMITING (Estratificado)
// ============================
// Rate limiting estratificado por rota
// NÃO usar authLimiter em /api/auth inteiro — auth/me e auth/logout
// ficam sob apiLimiter (300/min) para não bloquear uso normal.
// Login/register/refresh têm seus próprios limiters nas rotas.
app.use('/api/public', publicLimiter);
app.use('/api/service-orders/portal', publicLimiter);
app.use('/api/reports', adminLimiter);
app.use('/api/system', adminLimiter);
app.use('/api', apiLimiter);

// ============================
// GLOBAL RBAC & API REGISTRY
// ============================
app.use('/api', globalRbacMiddleware);
app.use('/api', trialGuard);

// ============================
// HEALTH CHECK
// ============================
app.get('/api/health', async (_req, res) => {
    const startMemory = process.memoryUsage();
    const checks: Record<string, { status: string; latencyMs?: number; error?: string }> = {};

    // Check Database
    try {
        const dbStart = Date.now();
        await prisma.$queryRaw`SELECT 1`;
        checks.database = { status: 'ok', latencyMs: Date.now() - dbStart };
    } catch (err: any) {
        checks.database = { status: 'error', error: err.message };
    }

    // Check Redis
    try {
        const redisStart = Date.now();
        await redis.ping();
        checks.redis = { status: 'ok', latencyMs: Date.now() - redisStart };
    } catch (err: any) {
        checks.redis = { status: 'error', error: err.message };
    }

    const allHealthy = Object.values(checks).every(c => c.status === 'ok');

    res.status(allHealthy ? 200 : 503).json({
        success: true,
        data: {
            status: allHealthy ? 'ok' : 'degraded',
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
            environment: env.NODE_ENV,
            checks,
            memoryUsage: {
                heapUsed: Math.round(startMemory.heapUsed / 1024 / 1024),
                heapTotal: Math.round(startMemory.heapTotal / 1024 / 1024),
            }
        },
    });
});

// ============================
// PUBLIC ROUTES (sem autenticação)
// ============================
app.get('/api/public/quotes/:id', (req, res, next) => QuoteController.getPublicQuote(req, res, next));
app.post('/api/public/quotes/:id/approve', (req, res, next) => QuoteController.approvePublicQuote(req, res, next));
app.post('/api/public/quotes/:id/reject', (req, res, next) => QuoteController.rejectPublicQuote(req, res, next));

// ============================
// ROUTES (carregados dinamicamente para evitar ciclos ESM)
// ============================
async function setupRoutes() {
    logger.info('Loading routes dynamically...');

    const [
        authMod,
        clientMod,
        serviceOrderMod,
        osPhotoMod,
        productMod,
        cardMachineMod,
        saleMod,
        deviceMod,
        devicePurchaseMod,
        deviceTradeInMod,
        deviceSaleMod,
        deviceDemandMod,
        cashRegisterMod,
        financeMod,
        employeeMod,
        goalMod,
        teamMod,
        warrantyMod,
        quoteMod,
        taskMod,
        auditMod,
        reportMod,
        printMod,
        storeMod,
        uploadMod,
        dashboardMod,
        suggestionMod,
        systemMod,
        publicCatalogMod,
        pdvMod,
        trialMod,
    ] = await Promise.all([
        console.log('[DEBUG] Starting route imports...') || import('./modules/auth/auth.routes.js'),
        import('./modules/clients/client.routes.js'),
        import('./modules/service-orders/service-order.routes.js'),
        import('./modules/service-orders/os-photo.routes.js'),
        import('./modules/products/product.routes.js'),
        import('./modules/card-machines/card-machine.routes.js'),
        import('./modules/sales/sale.routes.js'),
        import('./modules/devices/device.routes.js'),
        import('./modules/devices/purchase.routes.js'),
        import('./modules/devices/tradein.routes.js'),
        import('./modules/device-sales/device-sale.routes.js'),
        import('./modules/device-demands/demand.routes.js'),
        import('./modules/cash-registers/cash-register.routes.js'),
        import('./modules/finances/finance.routes.js'),
        import('./modules/employees/employee.routes.js'),
        import('./modules/goals/goal.routes.js'),
        import('./modules/goals/team.routes.js'),
        import('./modules/warranty_engine/warranty.routes.js'),
        import('./modules/quotes/quote.routes.js'),
        import('./modules/tasks/task.routes.js'),
        import('./modules/audit/audit.routes.js'),
        import('./modules/reports_engine/report.routes.js'),
        import('./modules/print/print.routes.js'),
        import('./modules/stores/store.routes.js'),
        import('./modules/upload/upload.routes.js'),
        import('./modules/dashboard/dashboard.routes.js'),
        import('./modules/suggestions/suggestion.routes.js'),
        import('./system/system.routes.js'),
        import('./modules/public/public-catalog.routes.js'),
        import('./modules/pdv_v2/pdv.routes.js'),
        import('./modules/trial/trial.routes.js'),
    ]);

    // Extract routes from modules (handle both default and named exports)
    const authRoutes = authMod.authRoutes || authMod.default;
    const clientRoutes = clientMod.clientRoutes || clientMod.default;
    const serviceOrderRoutes = serviceOrderMod.serviceOrderRoutes || serviceOrderMod.default;
    const osPhotoRoutes = osPhotoMod.osPhotoRoutes || osPhotoMod.default;
    const productRoutes = productMod.productRoutes || productMod.default;
    const cardMachineRoutes = cardMachineMod.cardMachineRoutes || cardMachineMod.default;
    const saleRoutes = saleMod.saleRoutes || saleMod.default;
    const deviceRoutes = deviceMod.deviceRoutes || deviceMod.default;
    const devicePurchaseRoutes = devicePurchaseMod.devicePurchaseRoutes || devicePurchaseMod.default;
    const deviceTradeInRoutes = deviceTradeInMod.deviceTradeInRoutes || deviceTradeInMod.default;
    const deviceSaleRoutes = deviceSaleMod.deviceSaleRoutes || deviceSaleMod.default;
    const deviceDemandRoutes = deviceDemandMod.deviceDemandRoutes || deviceDemandMod.default;
    const cashRegisterRoutes = cashRegisterMod.cashRegisterRoutes || cashRegisterMod.default;
    const financeRoutes = financeMod.financeRoutes || financeMod.default;
    const employeeRoutes = employeeMod.employeeRoutes || employeeMod.default;
    const goalRoutes = goalMod.goalRoutes || goalMod.default;
    const teamRoutes = teamMod.default as any;
    const warrantyRoutes = warrantyMod.warrantyRoutes || warrantyMod.default;
    const quoteRoutes = quoteMod.quoteRoutes || quoteMod.default;
    const taskRoutes = taskMod.taskRoutes || taskMod.default;
    const auditRoutes = auditMod.default as any;
    const reportRoutes = reportMod.default as any;
    const printRoutes = printMod.default as any;
    const storeRoutes = storeMod.storeRoutes || storeMod.default;
    const uploadRoutes = uploadMod.uploadRoutes || uploadMod.default;
    const dashboardRoutes = dashboardMod.dashboardRoutes || dashboardMod.default;
    const suggestionRoutes = suggestionMod.default as any;
    const systemRoutes = systemMod.systemRoutes || systemMod.default;
    const publicCatalogRoutes = publicCatalogMod.publicCatalogRoutes || publicCatalogMod.default;
    const pdvRoutesV2 = pdvMod.pdvRoutesV2 || pdvMod.default;
    const trialRoutes = trialMod.default as any;

    // Register all routes
    app.use('/api/auth', authRoutes);
    app.use('/api/clients', clientRoutes);
    app.use('/api/service-orders', serviceOrderRoutes);
    app.use('/api/os-photos', osPhotoRoutes);
    app.use('/api/products', productRoutes);
    app.use('/api/card-machines', cardMachineRoutes);
    app.use('/api/sales', saleRoutes);
    app.use('/api/devices', deviceRoutes);
    app.use('/api/device-purchases', devicePurchaseRoutes);
    app.use('/api/device-tradeins', deviceTradeInRoutes);
    app.use('/api/device-sales', deviceSaleRoutes);
    app.use('/api/device-demands', deviceDemandRoutes);
    app.use('/api/cash-registers', cashRegisterRoutes);
    app.use('/api/audit', auditRoutes);
    app.use('/api/reports', reportRoutes);
    app.use(['/api/financial', '/api/finances'], financeRoutes);
    app.use('/api/employees', employeeRoutes);
    app.use('/api/goals', goalRoutes);
    app.use('/api/teams', teamRoutes);
    app.use('/api/warranties', warrantyRoutes);
    app.use('/api/quotes', quoteRoutes);
    app.use('/api/tasks', taskRoutes);
    app.use('/api/suggestions', suggestionRoutes);
    app.use('/api/print', printRoutes);
    app.use('/api/stores', storeRoutes);
    app.use('/api/upload', uploadRoutes);
    app.use('/api/dashboard', dashboardRoutes);
    app.use('/api/system', systemRoutes);
    app.use('/api/public/catalogo', publicCatalogRoutes);
    app.use('/api/pdv_v2', pdvRoutesV2);
    app.use('/api/trial', trialRoutes);

    logger.info('All routes loaded successfully');

    // ============================
    // 404 HANDLER
    // ============================
    app.use((_req, res) => {
        res.status(404).json({
            success: false,
            error: {
                code: 'NOT_FOUND',
                message: 'Route not found',
            },
        });
    });

    // ============================
    // ERROR HANDLER (global)
    // ============================
    app.use(errorHandler);
}

// Exportar função de setup para ser chamada pelo server.ts
export { app, setupRoutes };
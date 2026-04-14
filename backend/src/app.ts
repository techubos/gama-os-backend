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
import { ONE_YEAR_SECONDS, ONE_HOUR_SECONDS } from './constants.js';

// Middleware
import { errorHandler } from './middleware/error-handler.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { requestLogger } from './middleware/request-logger.js';

/**
 * Helper para extrair router de módulos carregados dinamicamente.
 * Lida com a diferença entre ESM e CommonJS:
 * - ESM: mod.default (pode ser o router diretamente ou { default: router })
 * - CommonJS: mod.default.default (wrapped pelo sistema de módulos do Node)
 */
function extractRouter(mod: any): any {
    if (!mod) return null;
    // CommonJS wrapped: { default: { default: router } }
    if (mod.default?.default) return mod.default.default;
    // Normal: { default: router } ou { router }
    if (mod.default) return mod.default;
    // Direct export
    return mod;
}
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
        logger.debug(`CORS Request from origin: ${origin}`);
        if (!origin || env.CORS_ORIGINS.includes(origin) || env.NODE_ENV === 'development') {
            callback(null, true);
        } else {
            logger.warn(`CORS Blocked for origin: ${origin}`);
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id', 'X-Request-Id', 'X-CSRF-Token'],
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
        res.setHeader('Strict-Transport-Security', `max-age=${ONE_YEAR_SECONDS}; includeSubDomains`);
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
// SECURITY FIX: Added tenant ownership validation (was cross-tenant exposure)
// URLs saved in DB look like /uploads/os-photos/filename.jpg
// We serve them here with auth check + ownership validation
// ============================
app.get('/uploads/:type/:filename', _authMiddleware as any, _tenantMiddleware as any, async (req, res, next) => {
    try {
        const type = req.params.type as string;
        const filename = req.params.filename as string;
        const storeId = (req as any).tenantId as string;

        if (!storeId) {
            return res.status(401).json({ success: false, error: 'Unauthorized' });
        }

        // Validate allowed types
        if (!['os-photos', 'generic', 'device-photos'].includes(type)) {
            return res.status(404).json({ success: false, error: 'Not found' });
        }

        // Sanitize filename — prevent path traversal
        if (filename.includes('..') || filename.includes('/') || filename.includes('\\') || filename.includes('\x00')) {
            return res.status(400).json({ success: false, error: 'Invalid filename' });
        }
        if (!/^[a-zA-Z0-9][a-zA-Z0-9\-_]*\.[a-zA-Z0-9]+$/.test(filename)) {
            return res.status(400).json({ success: false, error: 'Invalid filename format' });
        }

        // SECURITY: Validate ownership per type (cross-tenant isolation)
        const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', type);

        if (type === 'os-photos') {
            const osPhoto = await prisma.oSPhoto.findFirst({
                where: { filename, storeId },
                select: { storeId: true },
                take: 1,
            });
            if (!osPhoto) {
                const filePath = path.resolve(UPLOAD_DIR, filename);
                try { await fs.promises.stat(filePath); } catch {
                    return res.status(404).json({ success: false, error: 'Not found' });
                }
                return res.status(403).json({ success: false, error: 'Access denied' });
            }
            if (osPhoto.storeId !== storeId) {
                return res.status(403).json({ success: false, error: 'Access denied' });
            }
        }
        else if (type === 'generic') {
            const products = await prisma.product.findMany({
                where: { storeId },
                select: { photos: true },
                take: 500, // SECURITY: hard limit
            });
            const hasOwnership = products.some((p: any) => {
                const photos = p.photos as string[] | null;
                return photos?.some((url: string) => url.includes(filename)) ?? false;
            });
            if (!hasOwnership) {
                const filePath = path.resolve(UPLOAD_DIR, filename);
                try { await fs.promises.stat(filePath); } catch {
                    return res.status(404).json({ success: false, error: 'Not found' });
                }
                return res.status(403).json({ success: false, error: 'Access denied' });
            }
        }
        else if (type === 'device-photos') {
            const deviceUnits = await prisma.deviceUnit.findMany({
                where: { storeId },
                select: { photos: true },
                take: 500, // SECURITY: hard limit
            });
            const hasOwnership = deviceUnits.some((d: any) => {
                const photos = d.photos as string[] | null;
                return photos?.some((url: string) => url.includes(filename)) ?? false;
            });
            if (!hasOwnership) {
                const filePath = path.resolve(UPLOAD_DIR, filename);
                try { await fs.promises.stat(filePath); } catch {
                    return res.status(404).json({ success: false, error: 'Not found' });
                }
                return res.status(403).json({ success: false, error: 'Access denied' });
            }
        }

        const filePath = path.resolve(UPLOAD_DIR, filename);

        try {
            await fs.promises.stat(filePath);
        } catch {
            return res.status(404).json({ success: false, error: 'Not found' });
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentTypes: Record<string, string> = {
            '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
            '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf',
            '.heic': 'image/heic', '.heif': 'image/heif',
        };
        res.setHeader('Content-Type', contentTypes[ext] || 'application/octet-stream');
        res.setHeader('Cache-Control', `private, max-age=${ONE_HOUR_SECONDS}`);
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('X-Content-Type-Options', 'nosniff');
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
app.get('/api/public/warranties/:token', (req, res, next) => WarrantyController.getByToken(req, res, next));

// ============================
// ROUTES (carregados dinamicamente para evitar ciclos ESM)
// ============================
async function setupRoutes() {
    logger.info('Loading routes dynamically...');

    logger.debug('Starting route imports...');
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
        subscriptionMod,
        adminMod,
        onboardingMod,
        couponMod,
        affiliateMod,
        diagnosticoMod,
    ] = await Promise.all([
        import('./modules/auth/auth.routes.js'),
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
        import('./modules/subscription/subscription.routes.js'),
        import('./modules/admin/admin.routes.js'),
        import('./modules/onboarding/onboarding.routes.js'),
        import('./modules/coupons/coupon.routes.js'),
        import('./modules/affiliates/affiliate.routes.js'),
        import('./modules/diagnostico/diagnostico.routes.js'),
    ]);

    // Extract routes from modules (handle both ESM and CommonJS wrapped exports)
    const authRoutes = authMod.authRoutes || extractRouter(authMod);
    const clientRoutes = clientMod.clientRoutes || extractRouter(clientMod);
    const serviceOrderRoutes = serviceOrderMod.serviceOrderRoutes || extractRouter(serviceOrderMod);
    const osPhotoRoutes = osPhotoMod.osPhotoRoutes || extractRouter(osPhotoMod);
    const productRoutes = productMod.productRoutes || extractRouter(productMod);
    const cardMachineRoutes = cardMachineMod.cardMachineRoutes || extractRouter(cardMachineMod);
    const saleRoutes = saleMod.saleRoutes || extractRouter(saleMod);
    const deviceRoutes = deviceMod.deviceRoutes || extractRouter(deviceMod);
    const devicePurchaseRoutes = devicePurchaseMod.devicePurchaseRoutes || extractRouter(devicePurchaseMod);
    const deviceTradeInRoutes = deviceTradeInMod.deviceTradeInRoutes || extractRouter(deviceTradeInMod);
    const deviceSaleRoutes = deviceSaleMod.deviceSaleRoutes || extractRouter(deviceSaleMod);
    const deviceDemandRoutes = deviceDemandMod.deviceDemandRoutes || extractRouter(deviceDemandMod);
    const cashRegisterRoutes = cashRegisterMod.cashRegisterRoutes || extractRouter(cashRegisterMod);
    const financeRoutes = financeMod.financeRoutes || extractRouter(financeMod);
    const employeeRoutes = employeeMod.employeeRoutes || extractRouter(employeeMod);
    const goalRoutes = goalMod.goalRoutes || extractRouter(goalMod);
    const teamRoutes = extractRouter(teamMod);
    const warrantyRoutes = warrantyMod.warrantyRoutes || extractRouter(warrantyMod);
    const quoteRoutes = quoteMod.quoteRoutes || extractRouter(quoteMod);
    const taskRoutes = taskMod.taskRoutes || extractRouter(taskMod);
    const auditRoutes = extractRouter(auditMod);
    const reportRoutes = extractRouter(reportMod);
    const printRoutes = extractRouter(printMod);
    const storeRoutes = storeMod.storeRoutes || extractRouter(storeMod);
    const uploadRoutes = uploadMod.uploadRoutes || extractRouter(uploadMod);
    const dashboardRoutes = dashboardMod.dashboardRoutes || extractRouter(dashboardMod);
    const suggestionRoutes = extractRouter(suggestionMod);
    const systemRoutes = systemMod.systemRoutes || extractRouter(systemMod);
    const publicCatalogRoutes = publicCatalogMod.publicCatalogRoutes || extractRouter(publicCatalogMod);
    const pdvRoutesV2 = pdvMod.pdvRoutesV2 || extractRouter(pdvMod);
    const trialRoutes = extractRouter(trialMod);
    const subscriptionRoutes = subscriptionMod.subscriptionRoutes || extractRouter(subscriptionMod);
    const adminRoutes = extractRouter(adminMod);
    const onboardingRoutes = extractRouter(onboardingMod);
    const couponRoutes = couponMod.couponRoutes || extractRouter(couponMod);
    const affiliateRoutes = affiliateMod.affiliateRoutes || extractRouter(affiliateMod);
    const diagnosticoRoutes = diagnosticoMod.diagnosticoRoutes || extractRouter(diagnosticoMod);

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
    app.use('/api/subscription', subscriptionRoutes);
    app.use('/api/admin', adminRoutes);
    app.use('/api/onboarding', onboardingRoutes);
    app.use('/api/coupons', couponRoutes);
    app.use('/api/affiliates', affiliateRoutes);
    app.use('/api/diagnostico', diagnosticoRoutes);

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
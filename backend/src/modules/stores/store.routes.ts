import { Router } from 'express';
import { StoreController } from './store.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { requireFeature } from '../../middleware/plan-guard.middleware.js';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { linkBioUpdateSchema } from './store.schemas.js';
import { AppError } from '../../utils/errors.js';

const router = Router();

router.use(authenticate as any, injectTenant as any);

// Settings
router.get('/settings', requirePermission('settings:read'), StoreController.getSettings);
router.patch('/settings', requirePermission('settings:write'), StoreController.updateSettings);
router.get('/terms', requirePermission('settings:read'), StoreController.getLegalTerms);
router.get('/payment-methods', requirePermission('settings:read'), StoreController.getPaymentMethods);
router.get('/info', requirePermission('settings:read'), StoreController.getStoreInfo);

// ============================================================
// LINK BIO
// ============================================================

const LINK_BIO_THEMES = ['classico', 'moderno', 'dark', 'minimal'] as const;
const ALLOWED_SOCIAL_KEYS = ['whatsapp', 'phone', 'email', 'instagram', 'facebook', 'website'] as const;

function sanitizeLinkBioInput(body: unknown) {
    if (typeof body !== 'object' || body === null) {
        throw new AppError('Body inválido', 400);
    }
    const b = body as Record<string, unknown>;

    const social = (b.social as Record<string, unknown> | undefined);
    const sanitizedSocial: Record<string, string> = {};
    if (social) {
        for (const key of ALLOWED_SOCIAL_KEYS) {
            const val = social[key];
            if (typeof val === 'string' && val.length <= 255) {
                sanitizedSocial[key] = val;
            }
        }
    }

    const links = Array.isArray(b.links) ? b.links.map((link: unknown) => {
        if (typeof link !== 'object' || link === null) return null;
        const l = link as Record<string, unknown>;
        return {
            id: typeof l.id === 'string' ? l.id : undefined,
            title: typeof l.title === 'string' ? l.title.slice(0, 100) : '',
            url: typeof l.url === 'string' ? l.url.slice(0, 500) : '',
            icon: typeof l.icon === 'string' ? l.icon.slice(0, 50) : '',
            order: typeof l.order === 'number' ? Math.max(0, l.order) : 0,
            enabled: typeof l.enabled === 'boolean' ? l.enabled : true,
        };
    }).filter(Boolean) : [];

    const theme = typeof b.theme === 'string' && LINK_BIO_THEMES.includes(b.theme as typeof LINK_BIO_THEMES[number])
        ? b.theme
        : 'classico';

    return {
        links: links.slice(0, 20),
        theme,
        social: sanitizedSocial,
        enabled: typeof b.enabled === 'boolean' ? b.enabled : false,
        headline: typeof b.headline === 'string' ? b.headline.slice(0, 200) : null,
        bio: typeof b.bio === 'string' ? b.bio.slice(0, 500) : null,
    };
}

// GET /api/stores/link-bio - Obter configuração do Link Bio
router.get('/link-bio', requirePermission('settings:read'), async (req, res) => {
    try {
        const authReq = req as AuthenticatedRequest;
        const storeId = authReq.storeId!;

        const store = await prisma.store.findUnique({
            where: { id: storeId },
            select: { id: true, slug: true, name: true, linkBioConfig: true }
        });

        if (!store) {
            return res.status(404).json({ success: false, error: 'Store not found' });
        }

        const config = store.linkBioConfig as Record<string, unknown> || {
            links: [], theme: 'classico',
            social: { whatsapp: '', instagram: '', facebook: '', email: '' },
            enabled: false
        };

        res.json({ success: true, data: config });
    } catch (error: unknown) {
        logger.error('Error fetching link-bio:', error);
        res.status(500).json({ success: false, error: 'Internal server error' });
    }
});

// PUT /api/stores/link-bio - Atualizar configuração do Link Bio
router.put('/link-bio', requirePermission('settings:write'), async (req, res) => {
    try {
        const authReq = req as AuthenticatedRequest;
        const storeId = authReq.storeId!;

        // Validar e sanitizar input
        const sanitized = sanitizeLinkBioInput(req.body);

        const store = await prisma.store.update({
            where: { id: storeId },
            data: { linkBioConfig: sanitized as object },
            select: { id: true, slug: true, name: true, linkBioConfig: true }
        });

        res.json({ success: true, data: store.linkBioConfig });
    } catch (error: unknown) {
        if (error instanceof AppError) {
            res.status(error.statusCode || 400).json({ success: false, error: error.message });
        } else {
            logger.error('Error updating link-bio:', error);
            res.status(500).json({ success: false, error: 'Internal server error' });
        }
    }
});

// GET /api/stores/link-bio/public-url - Obter URL pública do Link Bio
router.get('/link-bio/public-url', requirePermission('settings:read'), async (req, res) => {
    try {
        const authReq = req as AuthenticatedRequest;
        const store = await prisma.store.findUnique({
            where: { id: authReq.storeId! },
            select: { slug: true }
        });

        if (!store) {
            return res.status(404).json({ success: false, error: 'Store not found' });
        }

        const baseUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
        const publicUrl = `${baseUrl}/link-bio?store=${store.slug}`;

        res.json({ success: true, data: { url: publicUrl, slug: store.slug } });
    } catch (error: unknown) {
        logger.error('Error generating public URL:', error);
        res.status(500).json({ success: false, error: 'Internal server error' });
    }
});

export { router as storeRoutes };

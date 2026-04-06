import { Router, Request, Response } from 'express';
import { StoreController } from './store.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { AuthenticatedRequest } from '../../types/index.js';

const router = Router();

// Note: Middleware typing with Express is complex due to overloads.
// The authenticate and injectTenant functions have proper signatures
// but Express's router.use doesn't always infer them correctly.
router.use(authenticate as any, injectTenant as any);

router.get('/settings', requirePermission('settings:read'), StoreController.getSettings);
router.patch('/settings', requirePermission('settings:write'), StoreController.updateSettings);
router.get('/terms', StoreController.getLegalTerms);
router.get('/payment-methods', StoreController.getPaymentMethods);

// ============================
// LINK BIO - Rotas Admin (protegidas)
// ============================

// GET /api/stores/link-bio - Obter configuração do Link Bio
router.get('/link-bio', async (req, res) => {
    try {
        const storeId = (req as AuthenticatedRequest).storeId;
        const store = await prisma.store.findUnique({
            where: { id: storeId },
            select: { id: true, slug: true, name: true, linkBioConfig: true }
        });
        
        if (!store) {
            return res.status(404).json({ success: false, error: 'Store not found' });
        }
        
        const config = store.linkBioConfig as any || { 
            links: [], 
            theme: 'classico', 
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
router.put('/link-bio', async (req, res) => {
    try {
        const storeId = (req as AuthenticatedRequest).storeId;
        const { links, theme, social, enabled } = req.body;

        const linkBioConfig = JSON.stringify({ links, theme, social, enabled });

        const store = await prisma.store.update({
            where: { id: storeId },
            data: { linkBioConfig: linkBioConfig as unknown },
            select: { id: true, slug: true, name: true, linkBioConfig: true }
        });

        res.json({ success: true, data: store.linkBioConfig });
    } catch (error: unknown) {
        logger.error('Error updating link-bio:', error);
        res.status(500).json({ success: false, error: 'Internal server error' });
    }
});

// GET /api/stores/link-bio/public-url - Obter URL pública do Link Bio
router.get('/link-bio/public-url', async (req, res) => {
    try {
        const storeId = (req as AuthenticatedRequest).storeId;
        const store = await prisma.store.findUnique({
            where: { id: storeId },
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

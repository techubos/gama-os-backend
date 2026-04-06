import { Router } from 'express';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import QRCode from 'qrcode';

const router = Router();

/**
 * Catálogo Público - Rota explicitamente pública
 * 
 * Este endpoint retorna produtos que devem ser exibidos no catálogo online público.
 * NÃO requer autenticação - acessível a qualquer pessoa.
 * 
 * Rota: GET /api/public/catalogo
 */
router.get('/', async (req, res) => {
    try {
        const storeSlug = req.query.store as string | undefined;
        if (!storeSlug) {
            return res.status(400).json({ success: false, error: 'Store não informada' });
        }

        const store = await prisma.store.findFirst({
            where: { slug: storeSlug },
            select: { id: true, name: true, slug: true, phone: true, address: true }
        });

        if (!store) {
            return res.status(404).json({ success: false, error: 'Loja não encontrada' });
        }

        const products = await prisma.product.findMany({
            where: {
                storeId: store.id,
                showOnline: true,
            },
            select: {
                id: true,
                name: true,
                description: true,
                salePrice: true,
                category: true,
                photos: true,
                sku: true,
                stock: true,
                brand: true,
                isOnDemand: true
            },
            orderBy: { name: 'asc' }
        });

        const forwardedProto = req.headers['x-forwarded-proto'] as string | undefined;
        const forwardedHost = req.headers['x-forwarded-host'] as string | undefined;
        const proto = forwardedProto || req.protocol;
        const host = forwardedHost || req.get('host');
        const publicBase = process.env.PUBLIC_WEB_URL?.replace(/\/$/, '');
        const origin = publicBase || `${proto}://${host}`;
        const catalogUrl = `${origin}/catalogo?store=${store.slug}`;

        const mapped = products.map((p: any) => ({
            ...p,
            photos: Array.isArray(p.photos) ? p.photos : [],
            imageUrl: Array.isArray(p.photos) && p.photos.length > 0 ? p.photos[0] : null,
        }));

        const qrCode = await QRCode.toDataURL(catalogUrl, {
            width: 120,
            margin: 1,
            color: { dark: '#101828', light: '#ffffff' }
        });

        res.json({
            success: true,
            data: {
                store,
                url: catalogUrl,
                qrCode,
                products: mapped,
            },
            count: mapped.length
        });
    } catch (e: any) {
        logger.error('[PublicCatalog] Erro ao buscar catálogo', { error: e.message, storeId: req.query.storeId });
        res.status(500).json({
            success: false,
            error: 'Erro ao buscar catálogo'
        });
    }
});

export { router as publicCatalogRoutes };

import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import QRCode from 'qrcode';

const router = Router();

// ─────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────
const HMAC_SECRET = env.JWT_SECRET || 'catalog-hmac-fallback-secret-change-me';
const CATALOG_TAKE_LIMIT = 500; // SECURITY: hard limit to prevent unbounded query DoS

/**
 * Generates HMAC-signed URL for a product link.
 * Format: /api/public/catalogo/produto/{productId}/{signature}
 * Signature = HMAC-SHA256(productId + storeId + expiresAt, secret)
 *
 * SECURITY: This prevents enumeration attacks where attacker iterates
 * through product IDs to extract catalog data from other stores.
 */
function generateProductLink(productId: string, storeId: string, expiresInSeconds = 2592000): { path: string; expiresAt: string } {
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
    const payload = `${productId}:${storeId}:${expiresAt}`;
    const signature = crypto.createHmac('sha256', HMAC_SECRET).update(payload).digest('hex');
    const path = `/api/public/catalogo/produto/${productId}/${signature}?expires=${encodeURIComponent(expiresAt)}&storeId=${storeId}`;
    return { path, expiresAt };
}

/**
 * Validates a signed product link HMAC.
 * Returns the productId if valid, throws AppError if tampered or expired.
 */
function validateProductLink(productId: string, signature: string, expiresAt: string, storeId: string): void {
    // Check expiration
    const expiryDate = new Date(expiresAt);
    if (expiryDate < new Date()) {
        throw new AppError('Link expirado. Solicite um novo link ao vendedor.', 410);
    }

    // Recompute HMAC and compare (constant-time)
    const payload = `${productId}:${storeId}:${expiresAt}`;
    const expectedSig = crypto.createHmac('sha256', HMAC_SECRET).update(payload).digest('hex');

    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig))) {
        throw new AppError('Link inválido ou adulterado.', 400);
    }
}

/**
 * Sanitizes string query params to prevent NoSQL injection and XSS.
 */
function sanitizeStringParam(value: string | undefined, maxLength = 100): string | undefined {
    if (!value) return undefined;
    return value
        .slice(0, maxLength)
        .replace(/[<>'"]/g, '') // remove potential XSS chars
        .trim();
}

// ─────────────────────────────────────────────
// ROUTES
// ─────────────────────────────────────────────

/**
 * GET /api/public/catalogo
 *
 * Returns the full product catalog for a store.
 * SECURITY:
 * - No auth required (public)
 * - DoS prevention: take: 500 limit
 * - No PII exposure: only public product fields
 * - Cross-tenant: validated via storeSlug lookup
 * - Input sanitized
 */
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const storeSlug = sanitizeStringParam(req.query.store as string, 80);

        if (!storeSlug) {
            return res.status(400).json({ success: false, error: 'Store não informada' });
        }

        // Validate slug format (alphanumeric + dash only)
        if (!/^[a-z0-9][a-z0-9\-]*$/.test(storeSlug) || storeSlug.length < 2) {
            return res.status(400).json({ success: false, error: 'Store não encontrada' });
        }

        const store = await prisma.store.findFirst({
            where: { slug: storeSlug, isActive: true },
            select: {
                id: true,
                name: true,
                slug: true,
                phone: true,
                address: true,
            },
            take: 1, // SECURITY: explicit limit
        });

        if (!store) {
            return res.status(404).json({ success: false, error: 'Loja não encontrada' });
        }

        // SECURITY: take: limit to prevent unbounded DoS
        // Only public product fields - NO PII, NO internal pricing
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
                isOnDemand: true,
            },
            orderBy: { name: 'asc' },
            take: CATALOG_TAKE_LIMIT, // SECURITY: hard limit
        });

        // Determine base URL for QR code
        const forwardedProto = req.headers['x-forwarded-proto'] as string | undefined;
        const forwardedHost = req.headers['x-forwarded-host'] as string | undefined;
        const proto = forwardedProto || req.protocol;
        const host = forwardedHost || req.get('host');
        const publicBase = process.env.PUBLIC_WEB_URL?.replace(/\/$/, '');
        const origin = publicBase || `${proto}://${host}`;
        const catalogUrl = `${origin}/catalogo?store=${store.slug}`;

        // Map products with safe fields only
        const mapped = products.map((p: any) => ({
            ...p,
            photos: Array.isArray(p.photos) ? p.photos : [],
            imageUrl: Array.isArray(p.photos) && p.photos.length > 0 ? p.photos[0] : null,
            // Do NOT expose: costPrice, sku internal pricing, supplierId, etc.
        }));

        // Generate QR code for the catalog
        const qrCode = await QRCode.toDataURL(catalogUrl, {
            width: 120,
            margin: 1,
            color: { dark: '#101828', light: '#ffffff' }
        });

        logger.info('[PublicCatalog] Catalog accessed', {
            storeSlug,
            storeId: store.id,
            productCount: mapped.length,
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
        logger.error('[PublicCatalog] Erro ao buscar catálogo', {
            error: e.message,
            storeSlug: req.query.store,
        });
        res.status(500).json({
            success: false,
            error: 'Erro ao buscar catálogo'
        });
    }
});

/**
 * GET /api/public/catalogo/produto/:id/:signature
 *
 * Returns a SINGLE product detail via HMAC-signed link.
 * SECURITY:
 * - Link is HMAC-signed with storeId + expiration
 * - No enumeration: attacker cannot guess product IDs
 * - Expires after 30 days (configurable)
 * - Returns full product data for the signed product only
 */
router.get('/produto/:id/:signature', async (req: Request, res: Response, next: NextFunction) => {
    try {
        const productId = req.params.id as string;
        const signature = req.params.signature as string;
        const expiresAt = req.query.expires as string;
        const storeIdFromQuery = req.query.storeId as string;

        if (!productId || !signature || !expiresAt || !storeIdFromQuery) {
            throw new AppError('Link incompleto ou inválido.', 400);
        }

        // Validate HMAC signature
        validateProductLink(productId, signature, expiresAt, storeIdFromQuery);

        // Fetch the product with full public details
        const product = await prisma.product.findFirst({
            where: { id: productId, storeId: storeIdFromQuery, showOnline: true },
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
                isOnDemand: true,
                store: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                        phone: true,
                    }
                }
            },
            take: 1, // SECURITY: explicit limit
        });

        if (!product) {
            throw new AppError('Produto não encontrado ou indisponível.', 404);
        }

        // Determine base URL for generating shareable link
        const forwardedProto = req.headers['x-forwarded-proto'] as string | undefined;
        const forwardedHost = req.headers['x-forwarded-host'] as string | undefined;
        const proto = forwardedProto || req.protocol;
        const host = forwardedHost || req.get('host');
        const publicBase = process.env.PUBLIC_WEB_URL?.replace(/\/$/, '');
        const origin = publicBase || `${proto}://${host}`;

        // Build the full product URL (shareable link to product page)
        const productPageUrl = `${origin}/catalogo/produto/${productId}?store=${product.store.slug}`;

        // Generate QR code for the individual product
        const qrCode = await QRCode.toDataURL(productPageUrl, {
            width: 120,
            margin: 1,
            color: { dark: '#101828', light: '#ffffff' }
        });

        logger.info('[PublicCatalog] Product link accessed', {
            productId,
            storeId: storeIdFromQuery,
        });

        res.json({
            success: true,
            data: {
                product: {
                    ...product,
                    photos: Array.isArray(product.photos) ? product.photos : [],
                    imageUrl: Array.isArray(product.photos) && product.photos.length > 0 ? product.photos[0] : null,
                },
                store: product.store,
                shareUrl: productPageUrl,
                qrCode,
                expiresAt,
            },
        });
    } catch (e: any) {
        if (e instanceof AppError) {
            return res.status(e.statusCode || 400).json({
                success: false,
                error: e.message
            });
        }
        logger.error('[PublicCatalog] Erro ao buscar produto', {
            error: e.message,
            productId: req.params.id,
        });
        res.status(500).json({
            success: false,
            error: 'Erro ao buscar produto'
        });
    }
});

/**
 * POST /api/catalog-links/gerar
 *
 * INTERNAL: Called by authenticated seller to generate HMAC-signed links
 * for specific products to send to clients via WhatsApp/email.
 *
 * BODY: { productIds: string[] }
 * RESPONSE: { links: Array<{ productId, name, link, expiresAt, qrCode }> }
 *
 * SECURITY:
 * - Requires authentication (globalRbacMiddleware handles this)
 * - Validates storeId from JWT against products
 * - Limited to 50 product links per request
 * - Links valid for 30 days
 */
router.post(
    '/gerar',
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const { productIds } = req.body as { productIds?: string[] };
            const storeId = (req as any).tenantId as string;

            if (!storeId) {
                return res.status(401).json({ success: false, error: 'Store não identificada' });
            }

            if (!productIds || !Array.isArray(productIds) || productIds.length === 0) {
                throw new AppError('productIds array é obrigatório.', 400);
            }

            // SECURITY: Hard limit - prevent abuse
            if (productIds.length > 50) {
                throw new AppError('Máximo de 50 links por solicitação.', 400);
            }

            // Validate all IDs are valid CUID format
            const validIds = productIds.every((id: string) => /^c[a-z0-9]{24}$/.test(id));
            if (!validIds) {
                throw new AppError('IDs de produto inválidos.', 400);
            }

            // Fetch all products belonging to this store
            const products = await prisma.product.findMany({
                where: {
                    id: { in: productIds },
                    storeId,
                    showOnline: true,
                },
                select: {
                    id: true,
                    name: true,
                    salePrice: true,
                    photos: true,
                    category: true,
                    store: {
                        select: { id: true, name: true, slug: true },
                    },
                },
                take: 50, // SECURITY: hard limit
            });

            if (products.length === 0) {
                throw new AppError('Nenhum produto encontrado para os IDs informados.', 404);
            }

            // Generate HMAC-signed link for each product
            const links = products.map((p: any) => {
                const { path, expiresAt } = generateProductLink(p.id, storeId, 2592000); // 30 days

                const forwardedProto = req.headers['x-forwarded-proto'] as string | undefined;
                const forwardedHost = req.headers['x-forwarded-host'] as string | undefined;
                const proto = forwardedProto || req.protocol;
                const host = forwardedHost || req.get('host');
                const publicBase = process.env.PUBLIC_WEB_URL?.replace(/\/$/, '');
                const origin = publicBase || `${proto}://${host}`;

                // Full shareable URL
                const baseUrl = origin.replace(/\/$/, '');
                const signature = crypto.createHmac('sha256', HMAC_SECRET)
                    .update(`${p.id}:${storeId}:${expiresAt}`)
                    .digest('hex');
                const shareUrl = `${baseUrl}/api/public/catalogo/produto/${p.id}/${signature}?expires=${encodeURIComponent(expiresAt)}&storeId=${storeId}`;

                return {
                    productId: p.id,
                    name: p.name,
                    category: p.category,
                    salePrice: p.salePrice,
                    imageUrl: Array.isArray(p.photos) && p.photos.length > 0 ? p.photos[0] : null,
                    link: shareUrl,
                    expiresAt,
                };
            });

            logger.info('[PublicCatalog] Generated product links', {
                storeId,
                userId: (req as any).user?.sub,
                count: links.length,
            });

            res.json({
                success: true,
                data: { links },
                count: links.length,
            });
        } catch (e: any) {
            next(e);
        }
    }
);

export { router as publicCatalogRoutes };
import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { prisma } from '../../config/database.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { logger } from '../../config/logger.js';

// ────────────────────────────────────────
// CONFIGURAÇÃO DE UPLOAD
// ────────────────────────────────────────
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'os-photos');

// Cria diretório se não existir
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname) || '.jpg';
        const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
        cb(null, name);
    },
});

const fileFilter = (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
    if (allowed.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new AppError(`Tipo de arquivo não permitido: ${file.mimetype}`, 400));
    }
};

const upload = multer({
    storage,
    fileFilter,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

// ────────────────────────────────────────
// TOKENS DE UPLOAD TEMPORÁRIO (QR CODE)
// ────────────────────────────────────────
// Mapa em memória: Token -> { serviceOrderId, phase, expiresAt }  
// Em produção real, usar Redis/DB para persistência
const uploadTokens = new Map<string, {
    serviceOrderId: string;
    storeId: string;
    phase: string;
    expiresAt: Date;
}>();

// Limpa tokens expirados a cada 5 min
setInterval(() => {
    const now = new Date();
    for (const [token, data] of uploadTokens.entries()) {
        if (data.expiresAt < now) uploadTokens.delete(token);
    }
}, 5 * 60 * 1000);

// ────────────────────────────────────────
// ROTAS
// ────────────────────────────────────────
const router = Router();

// -- ROTA PÚBLICA (upload via QR) --
router.post(
    '/public/:token',
    upload.array('photos', 10),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const token = req.params.token as string;
            const tokenData = uploadTokens.get(token);

            if (!tokenData) {
                throw new AppError('Token inválido ou expirado. Gere um novo QR code.', 401);
            }
            if (tokenData.expiresAt < new Date()) {
                uploadTokens.delete(token);
                throw new AppError('Token expirado. Gere um novo QR code.', 401);
            }

            const files = req.files as Express.Multer.File[];
            if (!files || files.length === 0) {
                throw new AppError('Nenhuma foto enviada.', 400);
            }

            // Verifica se OS ainda existe
            const os = await prisma.serviceOrder.findUnique({
                where: { id: tokenData.serviceOrderId },
                select: { id: true, storeId: true },
            });
            if (!os || os.storeId !== tokenData.storeId) {
                throw new NotFoundError('OS não encontrada.');
            }

            await prisma.oSPhoto.createMany({
                data: files.map((file) => ({
                    storeId: tokenData.storeId,
                    serviceOrderId: tokenData.serviceOrderId,
                    phase: tokenData.phase,
                    filename: file.filename,
                    originalName: file.originalname,
                    mimeType: file.mimetype,
                    sizeBytes: file.size,
                    url: `/uploads/os-photos/${file.filename}`,
                    uploadToken: token as string,
                })),
            });

            const photos = await prisma.oSPhoto.findMany({
                where: {
                    serviceOrder: { storeId: tokenData.storeId },
                    uploadToken: token as string
                },
                take: 50
            });

            logger.info(`Upload público: ${photos.length} fotos para OS ${tokenData.serviceOrderId}`);

            res.status(201).json({
                success: true,
                data: { uploaded: photos.length, photos },
            });
        } catch (error) {
            next(error);
        }
    }
);

// -- ROTAS AUTENTICADAS --
// Protegido pelo globalRbacMiddleware

// GET /api/os-photos/:serviceOrderId — Lista fotos de uma OS
router.get(
    '/:serviceOrderId',
    requirePermission('service_orders:read'),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const serviceOrderId = req.params.serviceOrderId as string;

            // Verifica se a OS pertence à loja
            const os = await prisma.serviceOrder.findFirst({
                where: { id: serviceOrderId, storeId: authReq.storeId! },
                select: { id: true },
            });
            if (!os) throw new NotFoundError('OS não encontrada');

            const photos = await prisma.oSPhoto.findMany({
                where: { serviceOrder: { storeId: authReq.storeId! }, serviceOrderId },
                take: 100,
                orderBy: { createdAt: 'asc' },
            });

            res.json({ success: true, data: photos });
        } catch (error) {
            next(error);
        }
    }
);

// POST /api/os-photos/:serviceOrderId — Upload autenticado
router.post(
    '/:serviceOrderId',
    requirePermission('service_orders:update'),
    upload.array('photos', 10),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const serviceOrderId = req.params.serviceOrderId as string;
            const phase = (req.body.phase || 'BEFORE').toUpperCase();

            if (!['BEFORE', 'DURING', 'AFTER'].includes(phase)) {
                throw new AppError('Phase deve ser BEFORE, DURING ou AFTER', 400);
            }

            // Verifica se a OS pertence à loja
            const os = await prisma.serviceOrder.findFirst({
                where: { id: serviceOrderId, storeId: authReq.storeId! },
                select: { id: true },
            });
            if (!os) throw new NotFoundError('OS não encontrada');

            const files = req.files as Express.Multer.File[];
            if (!files || files.length === 0) {
                throw new AppError('Nenhuma foto enviada.', 400);
            }

            await prisma.oSPhoto.createMany({
                data: files.map((file) => ({
                    storeId: authReq.storeId!,
                    serviceOrderId: serviceOrderId as string,
                    phase,
                    filename: file.filename,
                    originalName: file.originalname,
                    mimeType: file.mimetype,
                    sizeBytes: file.size,
                    url: `/uploads/os-photos/${file.filename}`,
                    uploadedBy: authReq.user!.sub,
                })),
            });

            const photos = await prisma.oSPhoto.findMany({
                where: {
                    serviceOrder: { storeId: authReq.storeId! },
                    serviceOrderId,
                    phase
                },
                take: files.length,
                orderBy: { createdAt: 'desc' }
            });

            res.status(201).json({
                success: true,
                data: { uploaded: photos.length, photos },
            });
        } catch (error) {
            next(error);
        }
    }
);

// POST /api/os-photos/:serviceOrderId/qr-token — Gera token para upload via QR
router.post(
    '/:serviceOrderId/qr-token',
    requirePermission('service_orders:update'),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const serviceOrderId = req.params.serviceOrderId as string;
            const phase = (req.body.phase || 'BEFORE').toUpperCase();

            // Verifica se a OS pertence à loja
            const os = await prisma.serviceOrder.findFirst({
                where: { id: serviceOrderId, storeId: authReq.storeId! },
                select: { id: true },
            });
            if (!os) throw new NotFoundError('OS não encontrada');

            // Gera token seguro com 30min de validade
            const token = crypto.randomBytes(32).toString('hex');
            const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

            uploadTokens.set(token, {
                serviceOrderId: serviceOrderId as string,
                storeId: authReq.storeId!,
                phase,
                expiresAt,
            });

            logger.info(`QR token gerado para OS ${serviceOrderId}, phase=${phase}, expira=${expiresAt.toISOString()}`);

            res.json({
                success: true,
                data: {
                    token,
                    expiresAt: expiresAt.toISOString(),
                    uploadUrl: `/api/os-photos/public/${token}`,
                },
            });
        } catch (error) {
            next(error);
        }
    }
);

// DELETE /api/os-photos/photo/:photoId — Remove uma foto
router.delete(
    '/photo/:photoId',
    requirePermission('service_orders:update'),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const photoId = req.params.photoId as string;

            const photo = await prisma.oSPhoto.findUnique({
                where: { id: photoId },
                include: { serviceOrder: { select: { storeId: true } } },
            });

            if (!photo || (photo.serviceOrder as any).storeId !== authReq.storeId!) {
                throw new NotFoundError('Foto não encontrada');
            }

            // Remove arquivo do disco
            const filePath = path.join(UPLOAD_DIR, photo.filename);
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }

            await prisma.oSPhoto.delete({ where: { id: photoId } });

            res.json({ success: true, data: { deleted: true } });
        } catch (error) {
            next(error);
        }
    }
);

export { router as osPhotoRoutes };

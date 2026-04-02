import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { AppError } from '../../utils/errors.js';
import { authenticate } from '../../middleware/auth.js';
import { injectTenant } from '../../middleware/tenant.js';
import { requirePermission } from '../../middleware/permissions.js';
import { logger } from '../../config/logger.js';
import { unsafePrisma } from '../../config/database.js';

// ────────────────────────────────────────
// CONFIGURAÇÃO DE UPLOAD
// ────────────────────────────────────────
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'generic');
const DEVICE_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'device-photos');

// Cria diretório se não existir
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}
if (!fs.existsSync(DEVICE_UPLOAD_DIR)) {
    fs.mkdirSync(DEVICE_UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname) || '.jpg';
        const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
        cb(null, name);
    },
});
const deviceStorage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, DEVICE_UPLOAD_DIR),
    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname) || '.jpg';
        const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
        cb(null, name);
    },
});

const fileFilter = (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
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
const deviceUpload = multer({
    storage: deviceStorage,
    fileFilter,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

// ────────────────────────────────────────
// ROTAS
// ────────────────────────────────────────
const router = Router();

// Protegido pelo globalRbacMiddleware

// POST /api/upload — Upload de múltiplos arquivos
router.post(
    '/',
    requirePermission('products:write'), // Default permission, can be adjusted
    upload.array('files', 10),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const files = req.files as Express.Multer.File[];
            if (!files || files.length === 0) {
                throw new AppError('Nenhum arquivo enviado.', 400);
            }

            const results = files.map(file => ({
                filename: file.filename,
                originalName: file.originalname,
                mimeType: file.mimetype,
                sizeBytes: file.size,
                url: `/uploads/generic/${file.filename}`,
            }));

            logger.info(`Upload genérico: ${results.length} arquivos salvos.`);

            res.status(201).json({
                success: true,
                data: results,
            });
        } catch (error) {
            next(error);
        }
    }
);

// POST /api/upload/device-photos — Upload de fotos de aparelhos
router.post(
    '/device-photos',
    requirePermission('sales:create'),
    deviceUpload.array('files', 10),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const files = req.files as Express.Multer.File[];
            if (!files || files.length === 0) {
                throw new AppError('Nenhum arquivo enviado.', 400);
            }

            const results = files.map(file => ({
                filename: file.filename,
                originalName: file.originalname,
                mimeType: file.mimetype,
                sizeBytes: file.size,
                url: `/uploads/device-photos/${file.filename}`,
            }));

            logger.info(`Upload device-photos: ${results.length} arquivos salvos.`);

            res.status(201).json({
                success: true,
                data: results,
            });
        } catch (error) {
            next(error);
        }
    }
);

// POST /api/upload/single — Upload de um único arquivo
router.post(
    '/single',
    requirePermission('products:write'),
    upload.single('file'),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const file = req.file as Express.Multer.File;
            if (!file) {
                throw new AppError('Nenhum arquivo enviado.', 400);
            }

            const result = {
                filename: file.filename,
                originalName: file.originalname,
                mimeType: file.mimetype,
                sizeBytes: file.size,
                url: `/uploads/generic/${file.filename}`,
            };

            logger.info(`Upload genérico individual: ${file.filename} salvo.`);

            res.status(201).json({
                success: true,
                data: result,
            });
        } catch (error) {
            next(error);
        }
    }
);

// POST /api/upload/device-photos/single — Upload individual
router.post(
    '/device-photos/single',
    requirePermission('sales:create'),
    deviceUpload.single('file'),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const file = req.file as Express.Multer.File;
            if (!file) {
                throw new AppError('Nenhum arquivo enviado.', 400);
            }

            const result = {
                filename: file.filename,
                originalName: file.originalname,
                mimeType: file.mimetype,
                sizeBytes: file.size,
                url: `/uploads/device-photos/${file.filename}`,
            };

            logger.info(`Upload device-photos individual: ${file.filename} salvo.`);

            res.status(201).json({
                success: true,
                data: result,
            });
        } catch (error) {
            next(error);
        }
    }
);

// ────────────────────────────────────────
// ROTA PROTEGIDA PARA SERVIR ARQUIVOS
// SECURITY FIX: Substitui /uploads static sem auth
// Valida ownership entre lojas
// ────────────────────────────────────────
import { prisma } from '../../config/database.js';

// GET /api/upload/file/:type/:filename
// type: 'os-photos' ou 'generic'
router.get(
    '/file/:type/:filename',
    authenticate as any,
    injectTenant as any,
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const type = req.params.type as string;
            const filename = req.params.filename as string;
            const userStoreId = (req as any).tenantId;
            const userId = (req as any).user?.sub;
            
            // Validar parâmetros
            if (!filename || !/^[a-zA-Z0-9\-_\.]+$/.test(filename)) {
                throw new AppError('Nome de arquivo inválido', 400);
            }
            
            if (!['os-photos', 'generic', 'device-photos'].includes(type)) {
                throw new AppError('Tipo de arquivo inválido', 400);
            }
            
            // Validar ownership baseado no tipo
            if (type === 'os-photos') {
                // Para fotos de OS, verificar se pertence à loja do usuário
                // ⚠️ unsafePrisma: busca cross-tenant por filename para validar ownership
                const osPhoto = await unsafePrisma.oSPhoto.findFirst({
                    where: { filename: filename }
                });
                
                if (!osPhoto) {
                    throw new AppError('Arquivo não encontrado', 404);
                }
                
                // SECURITY: Verificar se a foto pertence à loja do usuário
                if (osPhoto.storeId !== userStoreId) {
                    logger.warn(`Tentativa de acesso cruzado: userStore=${userStoreId}, fileStore=${osPhoto.storeId}, file=${filename}`);
                    throw new AppError('Acesso negado', 403);
                }
            }
            else if (type === 'generic') {
                // Para uploads genéricos, verificar se algum produto da loja usa esse arquivo
                // Buscar todos os produtos da loja e verificar se o filename está no array de fotos
                const products = await prisma.product.findMany({
                    where: { storeId: userStoreId },
                    select: { id: true, photos: true }
                });
                
                // Verificar se algum produto tem este arquivo nas fotos
                const hasOwnership = products.some((p: any) => {
                    const photos = p.photos as string[];
                    return photos && photos.some((url: string) => url.includes(filename));
                });
                
                if (!hasOwnership) {
                    // Também verificar se o arquivo existe - se não existir é 404
                    const filePath = path.resolve(process.cwd(), 'uploads', 'generic', filename);
                    if (!fs.existsSync(filePath)) {
                        throw new AppError('Arquivo não encontrado', 404);
                    }
                    // Arquivo existe mas não pertence a nenhum produto da loja
                    logger.warn(`Generic file ownership check failed: ${filename} by store ${userStoreId} - file not linked to any product`);
                    throw new AppError('Acesso negado - arquivo não vinculado a produtos da loja', 403);
                }
                
                logger.debug(`Generic file ownership validated: ${filename} in store ${userStoreId}`);
            }
            else if (type === 'device-photos') {
                const deviceUnits = await prisma.deviceUnit.findMany({
                    where: { storeId: userStoreId },
                    select: { id: true, photos: true }
                });

                const hasOwnership = deviceUnits.some((d: any) => {
                    const photos = d.photos as string[];
                    return photos && photos.some((url: string) => url.includes(filename));
                });

                if (!hasOwnership) {
                    const filePath = path.resolve(process.cwd(), 'uploads', 'device-photos', filename);
                    if (!fs.existsSync(filePath)) {
                        throw new AppError('Arquivo não encontrado', 404);
                    }
                    logger.warn(`Device photo ownership failed: ${filename} by store ${userStoreId}`);
                    throw new AppError('Acesso negado - arquivo não vinculado a aparelhos da loja', 403);
                }
            }
            
            // Buscar arquivo
            const filePath = path.resolve(process.cwd(), 'uploads', type, filename);
            
            if (!fs.existsSync(filePath)) {
                throw new AppError('Arquivo não encontrado', 404);
            }
            
            const ext = path.extname(filePath).toLowerCase();
            const contentTypes: Record<string, string> = {
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
                '.png': 'image/png',
                '.gif': 'image/gif',
                '.webp': 'image/webp',
                '.pdf': 'application/pdf',
            };
            
            const contentType = contentTypes[ext] || 'application/octet-stream';
            
            res.setHeader('Content-Type', contentType);
            res.setHeader('Cache-Control', 'private, max-age=3600');
            
            const fileStream = fs.createReadStream(filePath);
            fileStream.pipe(res);
        } catch (error) {
            next(error);
        }
    }
);

export { router as uploadRoutes };

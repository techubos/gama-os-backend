import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { AppError } from '../../utils/errors.js';
import { requirePermission } from '../../middleware/permissions.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AuthenticatedRequest } from '../../types/index.js';

// ─────────────────────────────────────────────
// CONSTANTES E CONFIGURAÇÃO
// ─────────────────────────────────────────────
const useS3 = !!(env.S3_BUCKET && env.S3_REGION);

// Diretórios locais (fallback para single-instance)
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'generic');
const DEVICE_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'device-photos');
const OS_PHOTOS_DIR = path.resolve(process.cwd(), 'uploads', 'os-photos');

const ALLOWED_MIME_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
    'application/pdf',
] as const;

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

// Magic bytes para validação de conteúdo (security-critical)
const MAGIC_BYTES: Record<string, { bytes: number[]; mime: string }[]> = {
    'image/jpeg': [{ bytes: [0xFF, 0xD8, 0xFF], mime: 'image/jpeg' }],
    'image/png': [{ bytes: [0x89, 0x50, 0x4E, 0x47], mime: 'image/png' }],
    'image/webp': [{ bytes: [0x52, 0x49, 0x46, 0x46], mime: 'image/webp' }], // RIFF...WEBP
    'image/heic': [
        { bytes: [0x00, 0x00, 0x00, 0x6A, 0x74, 0x69, 0x66], mime: 'image/heic' }, // ftyp/heic
        { bytes: [0x00, 0x00, 0x00, 0x6D, 0x69, 0x66, 0x68], mime: 'image/heif' }, // mifh/heif
    ],
    'image/heif': [
        { bytes: [0x00, 0x00, 0x00, 0x6A, 0x74, 0x69, 0x66], mime: 'image/heic' },
        { bytes: [0x00, 0x00, 0x00, 0x6D, 0x69, 0x66, 0x68], mime: 'image/heif' },
    ],
    'application/pdf': [{ bytes: [0x25, 0x50, 0x44, 0x46], mime: 'application/pdf' }], // %PDF
};

// Regex para validar nome de arquivo seguro
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9\-_]*(?<!_)\.[a-zA-Z0-9]+$/;

// ─────────────────────────────────────────────
// HELPERS DE VALIDAÇÃO E SEGURANÇA
// ─────────────────────────────────────────────

/**
 * Valida magic bytes do arquivo (content-aware validation).
 * CRITICAL: Impede que atacante mande .exe como .jpg.
 */
function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
    const signatures = MAGIC_BYTES[mimeType];
    if (!signatures || signatures.length === 0) return false;

    for (const sig of signatures) {
        const match = sig.bytes.every((byte, i) => buffer[i] === byte);
        if (match) return true;
    }

    logger.warn('[Upload] Magic byte validation failed', { mimeType });
    return false;
}

/**
 * Valida nome de arquivo: impede path traversal, caracteres especiais.
 */
function validateFilename(filename: string): string {
    // Bloquear extensão nulo ou vazio
    const ext = path.extname(filename).toLowerCase();
    if (!ext || ext.length < 2) {
        throw new AppError('Extensão de arquivo inválida', 400);
    }

    // Normalizar: forçar extensão para lowercase
    const basename = path.basename(filename, ext).replace(/[^a-zA-Z0-9\-_]/g, '_');

    // Validar padrão seguro
    const safeName = `${basename}${ext}`;
    if (!/^[a-zA-Z0-9][a-zA-Z0-9\-_]*\.[a-zA-Z0-9]+$/.test(safeName)) {
        throw new AppError('Nome de arquivo inválido', 400);
    }

    return safeName;
}

/**
 * Gera nome de arquivo seguro e único.
 * Sempre usa extensão original (normalizada), nome baseado em timestamp + entropy.
 */
function generateSecureFilename(originalname: string): string {
    const ext = path.extname(originalname).toLowerCase() || '.jpg';
    const name = path.basename(originalname, ext)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '_')
        .replace(/_{2,}/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 40); // Limitar tamanho do nome base

    return `${Date.now()}-${crypto.randomBytes(8).toString('hex')}-${name}${ext}`;
}

// ─────────────────────────────────────────────
// S3 UPLOAD
// ─────────────────────────────────────────────
const uploadToS3 = async (buffer: Buffer, key: string, mimetype: string): Promise<string> => {
    // @ts-ignore - S3 types optional, only needed when S3_BUCKET is configured
    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
    const s3 = new S3Client({
        region: env.S3_REGION!,
        credentials: env.S3_ACCESS_KEY_ID ? {
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
        } : undefined,
    });

    await s3.send(new PutObjectCommand({
        Bucket: env.S3_BUCKET!,
        Key: key,
        Body: buffer,
        ContentType: mimetype,
    }));

    return `https://${env.S3_BUCKET}.s3.${env.S3_REGION}.amazonaws.com/${key}`;
};

// ─────────────────────────────────────────────
// MULTER STORAGE CONFIGURATION
// ─────────────────────────────────────────────
const memoryStorage = multer.memoryStorage();

// Generic upload (products)
const genericStorage = useS3 ? memoryStorage : multer.diskStorage({
    destination: (_req, _file, cb) => {
        if (!fs.existsSync(UPLOAD_DIR)) {
            fs.mkdirSync(UPLOAD_DIR, { recursive: true });
        }
        cb(null, UPLOAD_DIR);
    },
    filename: (_req, file, cb) => {
        cb(null, generateSecureFilename(file.originalname));
    },
});

// Device photos upload
const deviceStorage = useS3 ? memoryStorage : multer.diskStorage({
    destination: (_req, _file, cb) => {
        if (!fs.existsSync(DEVICE_UPLOAD_DIR)) {
            fs.mkdirSync(DEVICE_UPLOAD_DIR, { recursive: true });
        }
        cb(null, DEVICE_UPLOAD_DIR);
    },
    filename: (_req, file, cb) => {
        cb(null, generateSecureFilename(file.originalname));
    },
});

/**
 * Filtro de arquivo com validação dupla: mime type + magic bytes.
 */
function secureFileFilter(_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) {
    const mimeType = file.mimetype as typeof ALLOWED_MIME_TYPES[number];

    // Primeiro: validar mimetype已知
    if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
        logger.warn('[Upload] Blocked: unsupported mime type', { mime: file.mimetype, originalName: file.originalname });
        cb(new AppError(`Tipo de arquivo não permitido: ${file.mimetype}`, 400));
        return;
    }

    // Segundo: validar magic bytes (conteúdo real)
    // Lecompse 2 bytes suficientes para identificar o tipo
    const headerBuffer = file.buffer.slice(0, 12);
    if (!validateMagicBytes(headerBuffer, mimeType)) {
        logger.warn('[Upload] Blocked: magic byte mismatch', { mime: file.mimetype, originalName: file.originalname });
        cb(new AppError('Arquivo com conteúdo inválido para o tipo declarado', 400));
        return;
    }

    cb(null, true);
}

const upload = multer({
    storage: genericStorage,
    fileFilter: secureFileFilter,
    limits: { fileSize: MAX_FILE_SIZE },
});

const deviceUpload = multer({
    storage: deviceStorage,
    fileFilter: secureFileFilter,
    limits: { fileSize: MAX_FILE_SIZE },
});

// ─────────────────────────────────────────────
// ROTAS
// ─────────────────────────────────────────────
const router = Router();

/**
 * POST /api/upload — Upload de múltiplos arquivos genéricos.
 * Arquivos são salvos no disco/S3 ANTES do response (padrão multer).
 * O caller é responsável por vincular o filename retornado ao registro
 * correspondente (ex: product.photos).
 */
router.post(
    '/',
    requirePermission('products:write'),
    upload.array('files', 10),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;

            const files = req.files as Express.Multer.File[];
            if (!files || files.length === 0) {
                throw new AppError('Nenhum arquivo enviado.', 400);
            }

            // Validate storeId from JWT (tenant isolation)
            if (!storeId) {
                throw new AppError('Store não identificada', 401);
            }

            const results = await Promise.all(files.map(async (file) => {
                const safeFilename = generateSecureFilename(file.originalname);

                if (useS3) {
                    const key = `uploads/generic/${storeId}/${safeFilename}`;
                    const url = await uploadToS3(file.buffer, key, file.mimetype);
                    return {
                        filename: safeFilename,
                        originalName: file.originalname,
                        mimeType: file.mimetype,
                        sizeBytes: file.size,
                        url,
                        storeId,
                    };
                }

                // Local: filename já gerado pelo multer diskStorage
                return {
                    filename: file.filename,
                    originalName: file.originalname,
                    mimeType: file.mimetype,
                    sizeBytes: file.size,
                    url: `/uploads/generic/${file.filename}`,
                    storeId,
                };
            }));

            logger.info('[Upload] Generic upload completed', {
                storeId,
                userId: authReq.user?.sub,
                count: results.length,
                totalSize: results.reduce((s, r) => s + r.sizeBytes, 0),
            });

            res.status(201).json({ success: true, items: results });
        } catch (error) {
            next(error);
        }
    }
);

/**
 * POST /api/upload/device-photos — Upload de fotos de aparelhos.
 */
router.post(
    '/device-photos',
    requirePermission('sales:create'),
    deviceUpload.array('files', 10),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;

            if (!storeId) {
                throw new AppError('Store não identificada', 401);
            }

            const files = req.files as Express.Multer.File[];
            if (!files || files.length === 0) {
                throw new AppError('Nenhum arquivo enviado.', 400);
            }

            const results = await Promise.all(files.map(async (file) => {
                const safeFilename = generateSecureFilename(file.originalname);

                if (useS3) {
                    const key = `uploads/device-photos/${storeId}/${safeFilename}`;
                    const url = await uploadToS3(file.buffer, key, file.mimetype);
                    return {
                        filename: safeFilename,
                        originalName: file.originalname,
                        mimeType: file.mimetype,
                        sizeBytes: file.size,
                        url,
                        storeId,
                    };
                }

                return {
                    filename: file.filename,
                    originalName: file.originalname,
                    mimeType: file.mimetype,
                    sizeBytes: file.size,
                    url: `/uploads/device-photos/${file.filename}`,
                    storeId,
                };
            }));

            logger.info('[Upload] Device photos upload completed', {
                storeId,
                userId: authReq.user?.sub,
                count: results.length,
            });

            res.status(201).json({ success: true, items: results });
        } catch (error) {
            next(error);
        }
    }
);

/**
 * POST /api/upload/single — Upload de um único arquivo genérico.
 */
router.post(
    '/single',
    requirePermission('products:write'),
    upload.single('file'),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;

            if (!storeId) {
                throw new AppError('Store não identificada', 401);
            }

            const file = req.file as Express.Multer.File;
            if (!file) {
                throw new AppError('Nenhum arquivo enviado.', 400);
            }

            const safeFilename = generateSecureFilename(file.originalname);
            let result: any;

            if (useS3) {
                const key = `uploads/generic/${storeId}/${safeFilename}`;
                const url = await uploadToS3(file.buffer, key, file.mimetype);
                result = {
                    filename: safeFilename,
                    originalName: file.originalname,
                    mimeType: file.mimetype,
                    sizeBytes: file.size,
                    url,
                    storeId,
                };
            } else {
                result = {
                    filename: file.filename,
                    originalName: file.originalname,
                    mimeType: file.mimetype,
                    sizeBytes: file.size,
                    url: `/uploads/generic/${file.filename}`,
                    storeId,
                };
            }

            logger.info('[Upload] Single generic upload completed', {
                storeId,
                userId: authReq.user?.sub,
                filename: safeFilename,
            });

            res.status(201).json({ success: true, items: result });
        } catch (error) {
            next(error);
        }
    }
);

/**
 * POST /api/upload/device-photos/single — Upload individual de foto de aparelho.
 */
router.post(
    '/device-photos/single',
    requirePermission('sales:create'),
    deviceUpload.single('file'),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;

            if (!storeId) {
                throw new AppError('Store não identificada', 401);
            }

            const file = req.file as Express.Multer.File;
            if (!file) {
                throw new AppError('Nenhum arquivo enviado.', 400);
            }

            const safeFilename = generateSecureFilename(file.originalname);
            let result: any;

            if (useS3) {
                const key = `uploads/device-photos/${storeId}/${safeFilename}`;
                const url = await uploadToS3(file.buffer, key, file.mimetype);
                result = {
                    filename: safeFilename,
                    originalName: file.originalname,
                    mimeType: file.mimetype,
                    sizeBytes: file.size,
                    url,
                    storeId,
                };
            } else {
                result = {
                    filename: file.filename,
                    originalName: file.originalname,
                    mimeType: file.mimetype,
                    sizeBytes: file.size,
                    url: `/uploads/device-photos/${file.filename}`,
                    storeId,
                };
            }

            logger.info('[Upload] Single device photo upload completed', {
                storeId,
                userId: authReq.user?.sub,
                filename: safeFilename,
            });

            res.status(201).json({ success: true, items: result });
        } catch (error) {
            next(error);
        }
    }
);

// ─────────────────────────────────────────────
// SERVIDOR DE ARQUIVOS PROTEGIDO
// ─────────────────────────────────────────────

/**
 * GET /api/upload/file/:type/:filename
 * Serve arquivos com validação de ownership por loja (tenant isolation).
 * type: 'os-photos' | 'generic' | 'device-photos'
 *
 * SECURITY: Substitui /uploads static sem auth. Valida storeId do JWT
 * contra storeId do recurso. Path traversal bloqueado.
 */
router.get(
    '/file/:type/:filename',
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId;
            const userId = authReq.user?.sub;

            if (!storeId) {
                throw new AppError('Store não identificada', 401);
            }

            const type = req.params.type as string;
            const filename = req.params.filename as string;

            // ── SEGURANÇA PASS 1: Validar nome do arquivo ──
            // Bloquear path traversal
            if (filename.includes('..') || filename.includes('/') || filename.includes('\\') || filename.includes('\x00')) {
                logger.warn('[Upload] Path traversal attempt blocked', { filename, storeId });
                throw new AppError('Nome de arquivo inválido', 400);
            }

            // Validar padrão estrito: apenas alfanuméricos, hífen, underscore, ponto, extensão
            if (!/^[a-zA-Z0-9][a-zA-Z0-9\-_]*\.[a-zA-Z0-9]+$/.test(filename)) {
                throw new AppError('Nome de arquivo inválido', 400);
            }

            // Validar type permitido
            if (!['os-photos', 'generic', 'device-photos'].includes(type)) {
                throw new AppError('Tipo de arquivo inválido', 400);
            }

            // ── SEGURANÇA PASS 2: Validar extensão ──
            const ext = path.extname(filename).toLowerCase();
            const contentTypes: Record<string, string> = {
                '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
                '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf',
                '.heic': 'image/heic', '.heif': 'image/heif',
            };

            if (!contentTypes[ext]) {
                throw new AppError('Tipo de arquivo não permitido', 400);
            }

            // ── SEGURANÇA PASS 3: Ownership validation por tipo ──
            // Busca storeId do recurso e compara com storeId do JWT

            let fileOwnerStoreId: string | null = null;

            if (type === 'os-photos') {
                // Para OS photos, buscar no DB pelo filename + storeId
                const osPhoto = await prisma.oSPhoto.findFirst({
                    where: { filename, storeId },
                    select: { storeId: true },
                    take: 1,
                });
                fileOwnerStoreId = osPhoto?.storeId ?? null;

                if (!osPhoto) {
                    // Arquivo existe fisicamente?
                    const filePath = path.resolve(OS_PHOTOS_DIR, filename);
                    try { await fs.promises.stat(filePath); } catch {
                        throw new AppError('Arquivo não encontrado', 404);
                    }
                    throw new AppError('Arquivo não pertence a esta loja', 403);
                }
            }
            else if (type === 'generic') {
                // Para uploads genéricos, verificar se algum produto da loja usa esse arquivo
                // SECURITY: buscar apenas no storeId do usuário, com take:500 para evitar DoS
                const products = await prisma.product.findMany({
                    where: { storeId },
                    select: { id: true, photos: true },
                    take: 500, // SECURITY: hard limit
                });

                const hasOwnership = products.some((p: any) => {
                    const photos = p.photos as string[] | null;
                    return photos?.some((url: string) => url.includes(filename)) ?? false;
                });

                if (!hasOwnership) {
                    // Verificar se arquivo existe
                    const filePath = path.resolve(UPLOAD_DIR, filename);
                    try { await fs.promises.stat(filePath); } catch {
                        throw new AppError('Arquivo não encontrado', 404);
                    }
                    logger.warn('[Upload] Generic file ownership check failed', { filename, storeId });
                    throw new AppError('Arquivo não vinculado a produtos da loja', 403);
                }
                fileOwnerStoreId = storeId;
            }
            else if (type === 'device-photos') {
                // Buscar device units com este filename nas fotos
                const deviceUnits = await prisma.deviceUnit.findMany({
                    where: { storeId },
                    select: { id: true, photos: true },
                    take: 500, // SECURITY: hard limit
                });

                const hasOwnership = deviceUnits.some((d: any) => {
                    const photos = d.photos as string[] | null;
                    return photos?.some((url: string) => url.includes(filename)) ?? false;
                });

                if (!hasOwnership) {
                    const filePath = path.resolve(DEVICE_UPLOAD_DIR, filename);
                    try { await fs.promises.stat(filePath); } catch {
                        throw new AppError('Arquivo não encontrado', 404);
                    }
                    logger.warn('[Upload] Device photo ownership check failed', { filename, storeId });
                    throw new AppError('Arquivo não vinculado a aparelhos da loja', 403);
                }
                fileOwnerStoreId = storeId;
            }

            // ── SEGURANÇA PASS 4: Validar storeId do owner ──
            // Esta validação é redundante com a busca acima (já filtra por storeId),
            // mas garante defesa em profundidade
            if (fileOwnerStoreId && fileOwnerStoreId !== storeId) {
                logger.warn('[Upload] Cross-tenant file access attempt blocked', {
                    filename,
                    requestStoreId: storeId,
                    fileOwnerStoreId,
                });
                throw new AppError('Acesso negado', 403);
            }

            // ── PASS 5: Ler e servir arquivo ──
            const baseDir = type === 'os-photos' ? OS_PHOTOS_DIR
                : type === 'device-photos' ? DEVICE_UPLOAD_DIR
                : UPLOAD_DIR;

            const filePath = path.resolve(baseDir, filename);

            // Verificar existência
            try {
                await fs.promises.stat(filePath);
            } catch {
                throw new AppError('Arquivo não encontrado', 404);
            }

            // Servir arquivo com headers de segurança
            res.setHeader('Content-Type', contentTypes[ext] || 'application/octet-stream');
            res.setHeader('Content-Security-Policy', "default-src 'none'");
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Cache-Control', 'private, max-age=3600');
            res.setHeader('X-Frame-Options', 'DENY');

            const fileStream = fs.createReadStream(filePath);
            fileStream.pipe(res);

        } catch (error) {
            next(error);
        }
    }
);

export { router as uploadRoutes };
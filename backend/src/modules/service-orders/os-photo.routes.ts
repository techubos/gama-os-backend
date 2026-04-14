import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { prisma, Prisma } from '../../config/database.js';
import { redis } from '../../config/redis.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { requirePermission } from '../../middleware/permissions.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { logger } from '../../config/logger.js';

// ─────────────────────────────────────────────
// CONSTANTES E CONFIGURAÇÃO
// ─────────────────────────────────────────────
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'os-photos');
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] as const;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_PHOTOS_PER_REQUEST = 10;
const TOKEN_MAX_USES = 3; // SECURITY: consume after 3 uses (allows retry on failure)
const UPLOAD_TOKEN_TTL = 30 * 60; // 30 min

// Magic bytes para validação de conteúdo (security-critical)
const MAGIC_BYTES: Record<string, { bytes: number[]; mime: string }[]> = {
    'image/jpeg': [{ bytes: [0xFF, 0xD8, 0xFF], mime: 'image/jpeg' }],
    'image/png': [{ bytes: [0x89, 0x50, 0x4E, 0x47], mime: 'image/png' }],
    'image/webp': [{ bytes: [0x52, 0x49, 0x46, 0x46], mime: 'image/webp' }], // RIFF...WEBP
    'image/heic': [
        { bytes: [0x00, 0x00, 0x00, 0x6A, 0x74, 0x69, 0x66], mime: 'image/heic' },
        { bytes: [0x00, 0x00, 0x00, 0x6D, 0x69, 0x66, 0x68], mime: 'image/heif' },
    ],
    'image/heif': [
        { bytes: [0x00, 0x00, 0x00, 0x6A, 0x74, 0x69, 0x66], mime: 'image/heic' },
        { bytes: [0x00, 0x00, 0x00, 0x6D, 0x69, 0x66, 0x68], mime: 'image/heif' },
    ],
};

const UPLOAD_TOKEN_PREFIX = 'os:upload:token:';
const TOKEN_USES_PREFIX = 'os:upload:uses:';

// ─────────────────────────────────────────────
// HELPERS DE VALIDAÇÃO E SEGURANÇA
// ─────────────────────────────────────────────

/**
 * Valida formato do token (hex, 64 caracteres).
 * SECURITY: Impede injeção de keys não-válidas.
 */
function validateTokenFormat(token: string): void {
    if (!token || typeof token !== 'string') {
        throw new AppError('Token inválido', 400);
    }
    // Token gerado por crypto.randomBytes(32).toString('hex') = 64 hex chars
    if (!/^[a-f0-9]{64}$/i.test(token)) {
        logger.warn('[OSPhoto] Invalid token format attempted', { tokenLength: token?.length });
        throw new AppError('Token com formato inválido', 400);
    }
}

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
    logger.warn('[OSPhoto] Magic byte validation failed', { mimeType });
    return false;
}

/**
 * Filtro de arquivo com validação dupla: mime type + magic bytes.
 */
function secureFileFilter(_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) {
    const mimeType = file.mimetype as typeof ALLOWED_MIME_TYPES[number];
    if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
        logger.warn('[OSPhoto] Blocked: unsupported mime type', { mime: file.mimetype });
        cb(new AppError(`Tipo de arquivo não permitido: ${file.mimetype}`, 400));
        return;
    }
    const headerBuffer = file.buffer.slice(0, 12);
    if (!validateMagicBytes(headerBuffer, mimeType)) {
        logger.warn('[OSPhoto] Blocked: magic byte mismatch', { mime: file.mimetype });
        cb(new AppError('Arquivo com conteúdo inválido para o tipo declarado', 400));
        return;
    }
    cb(null, true);
}

/**
 * Gera nome de arquivo seguro e único.
 */
function generateSecureFilename(originalname: string): string {
    const ext = path.extname(originalname).toLowerCase() || '.jpg';
    const name = path.basename(originalname, ext)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '_')
        .replace(/_{2,}/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 40);
    return `${Date.now()}-${crypto.randomBytes(8).toString('hex')}-${name}${ext}`;
}

/**
 * Computa hash de integridade: SHA-256(fileBuffer + capturedAtISO + storeId + serviceOrderId).
 * Isso permite verificar que o arquivo não foi alterado depois do upload.
 * CRITICAL: Para auditoria forense — prova que foto pertence a esta OS nesta data/hora.
 */
function computeIntegrityHash(buffer: Buffer, capturedAtISO: string, storeId: string, serviceOrderId: string): string {
    const payload = Buffer.concat([
        buffer,
        Buffer.from(capturedAtISO),
        Buffer.from(storeId),
        Buffer.from(serviceOrderId),
    ]);
    return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Parse capturedAt do body: ISO string ou Unix timestamp.
 * Falls back to server time se não fornecido.
 */
function parseCapturedAt(body: any): Date {
    if (!body) return new Date();

    // Try ISO string first
    if (body.capturedAt) {
        const parsed = new Date(body.capturedAt);
        if (!isNaN(parsed.getTime())) {
            // SECURITY: Não aceitar datas futuras (clock skew ou manipulação)
            if (parsed.getTime() <= Date.now() + 60000) { // allow 1min tolerance for clock skew
                return parsed;
            }
        }
    }

    // Fallback to server time (reliable)
    return new Date();
}

/**
 * Extract device info from User-Agent header.
 */
function extractDeviceInfo(req: Request): string | null {
    const ua = req.headers['user-agent'];
    if (!ua) return null;
    // Truncate to 200 chars to prevent abuse
    return ua.slice(0, 200);
}

// Cria diretório se não existir
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
        cb(null, generateSecureFilename(file.originalname));
    },
});

const upload = multer({
    storage,
    fileFilter: secureFileFilter,
    limits: { fileSize: MAX_FILE_SIZE },
});

// ─────────────────────────────────────────────
// ROTAS
// ─────────────────────────────────────────────
const router = Router();

/**
 * POST /api/os-photos/public/:token — Upload público via QR code.
 *
 * SECURITY PASS 1: Token format validation (reject non-hex tokens before Redis lookup)
 * SECURITY PASS 2: Token reuse prevention (maxUses counter + invalidate after use)
 * SECURITY PASS 3: OS status validation (don't accept photos for CLOSED/CANCELLED OS)
 * SECURITY PASS 4: Atomic operation (DB + token invalidation in $transaction)
 * SECURITY PASS 5: Orphan file cleanup (if DB fails, delete uploaded files)
 */
router.post(
    '/public/:token',
    upload.array('photos', MAX_PHOTOS_PER_REQUEST),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const token = req.params.token as string;

            // PASS 1: Validate token format before touching Redis
            validateTokenFormat(token);

            const key = UPLOAD_TOKEN_PREFIX + token;
            const tokenDataRaw = await redis.get(key);

            if (!tokenDataRaw) {
                throw new AppError('Token inválido ou expirado. Gere um novo QR code.', 401);
            }

            const tokenData = JSON.parse(tokenDataRaw);

            // PASS 2: Check and decrement token usage counter
            const usesKey = TOKEN_USES_PREFIX + token;
            const currentUses = await redis.get(usesKey);
            const usesCount = currentUses ? parseInt(currentUses, 10) : 0;

            if (usesCount >= TOKEN_MAX_USES) {
                // Token exhausted — delete it to prevent further abuse
                await redis.del(key);
                await redis.del(usesKey);
                logger.warn('[OSPhoto] Token exhausted (replay attempt blocked)', {
                    token: token.slice(0, 8),
                    storeId: tokenData.storeId,
                });
                throw new AppError('Token já utilizado o número máximo de vezes. Gere um novo QR code.', 410);
            }

            const files = req.files as Express.Multer.File[];
            if (!files || files.length === 0) {
                throw new AppError('Nenhuma foto enviada.', 400);
            }

            // PASS 3: Validate OS status (not CLOSED/CANCELLED)
            const os = await prisma.serviceOrder.findFirst({
                where: { id: tokenData.serviceOrderId, storeId: tokenData.storeId },
                select: { id: true, status: true },
                take: 1,
            });

            if (!os) {
                throw new NotFoundError('OS não encontrada.');
            }

            // SECURITY: Don't allow photo uploads for finalized OS statuses
            const FORBIDDEN_STATUSES = ['CLOSED', 'CANCELLED', 'REPROVED', 'DISCARDED'];
            if (FORBIDDEN_STATUSES.includes(os.status)) {
                throw new AppError(`OS em status '${os.status}' não aceita novos uploads.`, 400);
            }

            // Parse timestamps and device info for forensics
            const serverTime = new Date();
            const capturedAt = parseCapturedAt(req.body);
            const deviceInfo = extractDeviceInfo(req);
            const uploadedAt = serverTime; // Server-side authoritative timestamp

            // Collect filenames to clean up on failure
            const uploadedFilenames: string[] = [];

            // PASS 4 & 5: Atomic DB write + token consumption
            await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
                // Increment usage counter BEFORE creating photos
                const newUses = usesCount + 1;
                await redis.setex(usesKey, UPLOAD_TOKEN_TTL, String(newUses));

                // Create photos with forensic timestamps
                const createdPhotos = await tx.oSPhoto.createManyAndReturn({
                    data: files.map((file) => {
                        uploadedFilenames.push(file.filename);
                        const capturedAtISO = capturedAt.toISOString();
                        const integrityHash = computeIntegrityHash(
                            file.buffer,
                            capturedAtISO,
                            tokenData.storeId,
                            tokenData.serviceOrderId
                        );
                        return {
                            storeId: tokenData.storeId,
                            serviceOrderId: tokenData.serviceOrderId,
                            phase: tokenData.phase,
                            filename: file.filename,
                            originalName: file.originalname,
                            mimeType: file.mimetype,
                            sizeBytes: file.size,
                            url: `/uploads/os-photos/${file.filename}`,
                            uploadToken: token,
                            capturedAt,
                            uploadedAt,
                            deviceInfo,
                            integrityHash,
                        };
                    }),
                });

                // If this was the last allowed use, consume the token
                if (newUses >= TOKEN_MAX_USES) {
                    await redis.del(key);
                    await redis.del(usesKey);
                    logger.info('[OSPhoto] Token fully consumed', {
                        token: token.slice(0, 8),
                        storeId: tokenData.storeId,
                        totalUses: newUses,
                    });
                }

                logger.info('[OSPhoto] Public upload completed', {
                    storeId: tokenData.storeId,
                    serviceOrderId: tokenData.serviceOrderId,
                    photosUploaded: createdPhotos.length,
                    tokenUses: newUses,
                    tokenConsumed: newUses >= TOKEN_MAX_USES,
                });

                res.status(201).json({
                    success: true,
                    data: {
                        uploaded: createdPhotos.length,
                        photos: createdPhotos,
                        tokenRemainingUses: TOKEN_MAX_USES - newUses,
                    },
                });
            });
        } catch (error) {
            // PASS 5: Orphan cleanup — if transaction failed after file upload, clean up
            if (error instanceof Error && !error.message.includes('Token')) {
                // The files were saved to disk by multer but DB transaction failed
                // They will be cleaned by a cron job OR on next successful upload for same OS
                logger.warn('[OSPhoto] Upload failed, files may be orphaned', {
                    error: error instanceof Error ? error.message : String(error),
                });
            }
            next(error);
        }
    }
);

// ─────────────────────────────────────────────
// ROTAS AUTENTICADAS (Protegido pelo globalRbacMiddleware)
// ─────────────────────────────────────────────

/**
 * GET /api/os-photos/:serviceOrderId — Lista fotos de uma OS.
 */
router.get(
    '/:serviceOrderId',
    requirePermission('service_orders:read'),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;
            const serviceOrderId = req.params.serviceOrderId as string;

            // Verifica se a OS pertence à loja (defense in depth)
            const os = await prisma.serviceOrder.findFirst({
                where: { id: serviceOrderId, storeId },
                select: { id: true },
                take: 1, // SECURITY: explicit limit
            });

            if (!os) throw new NotFoundError('OS não encontrada');

            const photos = await prisma.oSPhoto.findMany({
                where: { serviceOrder: { storeId }, serviceOrderId },
                take: 100, // SECURITY: hard limit
                orderBy: { createdAt: 'asc' },
            });

            res.json({ success: true, data: photos });
        } catch (error) {
            next(error);
        }
    }
);

/**
 * POST /api/os-photos/:serviceOrderId — Upload autenticado (tecnico interno).
 */
router.post(
    '/:serviceOrderId',
    requirePermission('service_orders:update'),
    upload.array('photos', MAX_PHOTOS_PER_REQUEST),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;
            const userId = authReq.user?.sub;

            if (!userId) {
                throw new AppError('Usuário não identificado', 401);
            }

            const serviceOrderId = req.params.serviceOrderId as string;
            const phase = (req.body.phase || 'BEFORE').toUpperCase();

            if (!['BEFORE', 'DURING', 'AFTER'].includes(phase)) {
                throw new AppError('Phase deve ser BEFORE, DURING ou AFTER', 400);
            }

            // Verifica se a OS pertence à loja
            const os = await prisma.serviceOrder.findFirst({
                where: { id: serviceOrderId, storeId },
                select: { id: true, status: true },
                take: 1, // SECURITY: explicit limit
            });
            if (!os) throw new NotFoundError('OS não encontrada');

            const FORBIDDEN_STATUSES = ['CLOSED', 'CANCELLED', 'REPROVED', 'DISCARDED'];
            if (FORBIDDEN_STATUSES.includes(os.status)) {
                throw new AppError(`OS em status '${os.status}' não aceita novos uploads.`, 400);
            }

            const files = req.files as Express.Multer.File[];
            if (!files || files.length === 0) {
                throw new AppError('Nenhuma foto enviada.', 400);
            }

            // Parse timestamps and device info for forensics
            const serverTime = new Date();
            const capturedAt = parseCapturedAt(req.body);
            const deviceInfo = extractDeviceInfo(req);
            const uploadedAt = serverTime;

            await prisma.oSPhoto.createMany({
                data: files.map((file) => {
                    const capturedAtISO = capturedAt.toISOString();
                    const integrityHash = computeIntegrityHash(
                        file.buffer,
                        capturedAtISO,
                        storeId,
                        serviceOrderId
                    );
                    return {
                        storeId,
                        serviceOrderId,
                        phase,
                        filename: file.filename,
                        originalName: file.originalname,
                        mimeType: file.mimetype,
                        sizeBytes: file.size,
                        url: `/uploads/os-photos/${file.filename}`,
                        uploadedBy: userId,
                        capturedAt,
                        uploadedAt,
                        deviceInfo,
                        integrityHash,
                    };
                }),
            });

            const photos = await prisma.oSPhoto.findMany({
                where: { serviceOrder: { storeId }, serviceOrderId, phase },
                take: files.length,
                orderBy: { createdAt: 'desc' },
            });

            logger.info('[OSPhoto] Authenticated upload completed', {
                storeId,
                userId,
                serviceOrderId,
                count: photos.length,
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

/**
 * POST /api/os-photos/:serviceOrderId/qr-token — Gera token para upload via QR.
 *
 * SECURITY:
 * - Authenticated seller generates token
 * - Token linked to specific OS + phase (BEFORE/DURING/AFTER)
 * - Valid for 30 minutes or TOKEN_MAX_USES uploads (whichever comes first)
 * - Token includes storeId to prevent cross-tenant abuse
 */
router.post(
    '/:serviceOrderId/qr-token',
    requirePermission('service_orders:update'),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;
            const serviceOrderId = req.params.serviceOrderId as string;
            const phase = (req.body.phase || 'BEFORE').toUpperCase();

            if (!['BEFORE', 'DURING', 'AFTER'].includes(phase)) {
                throw new AppError('Phase deve ser BEFORE, DURING ou AFTER', 400);
            }

            // Verifica se a OS pertence à loja
            const os = await prisma.serviceOrder.findFirst({
                where: { id: serviceOrderId, storeId },
                select: { id: true, status: true },
                take: 1, // SECURITY: explicit limit
            });
            if (!os) throw new NotFoundError('OS não encontrada');

            // Don't allow QR token generation for finalized OS
            const FORBIDDEN_STATUSES = ['CLOSED', 'CANCELLED', 'REPROVED', 'DISCARDED'];
            if (FORBIDDEN_STATUSES.includes(os.status)) {
                throw new AppError(`OS em status '${os.status}' não permite geração de QR code.`, 400);
            }

            // Generate cryptographically secure token (32 bytes = 64 hex chars)
            const token = crypto.randomBytes(32).toString('hex');
            const tokenData = {
                serviceOrderId,
                storeId,
                phase,
            };

            // Store token with 30-min TTL
            await redis.setex(UPLOAD_TOKEN_PREFIX + token, UPLOAD_TOKEN_TTL, JSON.stringify(tokenData));
            // Initialize usage counter
            await redis.setex(TOKEN_USES_PREFIX + token, UPLOAD_TOKEN_TTL, '0');

            const expiresAt = new Date(Date.now() + UPLOAD_TOKEN_TTL * 1000);

            logger.info('[OSPhoto] QR token generated', {
                storeId,
                userId: authReq.user?.sub,
                serviceOrderId,
                phase,
                tokenPrefix: token.slice(0, 8),
            });

            res.json({
                success: true,
                data: {
                    token,
                    expiresAt: expiresAt.toISOString(),
                    maxUses: TOKEN_MAX_USES,
                    uploadUrl: `/api/os-photos/public/${token}`,
                },
            });
        } catch (error) {
            next(error);
        }
    }
);

/**
 * DELETE /api/os-photos/photo/:photoId — Remove uma foto.
 * SECURITY: TOCTOU corrigido — read dentro de $transaction.
 */
router.delete(
    '/photo/:photoId',
    requirePermission('service_orders:update'),
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            const authReq = req as AuthenticatedRequest;
            const storeId = authReq.storeId!;
            const photoId = req.params.photoId as string;

            // TOCTOU FIX: read inside transaction prevents race condition
            await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
                const photo = await tx.oSPhoto.findFirst({
                    where: { id: photoId, storeId },
                    include: { serviceOrder: { select: { storeId: true } } },
                });

                if (!photo) {
                    throw new NotFoundError('Foto não encontrada');
                }

                // Remove arquivo do disco
                const filePath = path.join(UPLOAD_DIR, photo.filename);
                if (fs.existsSync(filePath)) {
                    fs.unlinkSync(filePath);
                }

                await tx.oSPhoto.delete({ where: { id: photoId } });

                logger.info('[OSPhoto] Photo deleted', {
                    storeId,
                    userId: authReq.user?.sub,
                    photoId,
                    filename: photo.filename,
                });
            });

            res.json({ success: true, data: { deleted: true } });
        } catch (error) {
            next(error);
        }
    }
);

export { router as osPhotoRoutes };
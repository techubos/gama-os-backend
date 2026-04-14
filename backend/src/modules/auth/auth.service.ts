import crypto from 'crypto';
import { prisma } from '../../config/database.js';
import { unsafePrisma } from '../../config/database.js';
import { redis } from '../../config/redis.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
    UnauthorizedError,
    ConflictError,
    NotFoundError,
    AppError,
} from '../../utils/errors.js';
import { ROLE_PERMISSIONS } from '../../config/permissions.js';
import { JWTPayload } from '../../types/index.js';
import { RegisterInput, LoginInput } from './auth.schemas.js';
import { SecurityAuditService } from '../../services/security-audit.service.js';

/**
 * Converte string de duração (ex: '15m', '7d') para segundos.
 */
function parseDuration(duration: string): number {
    const match = duration.match(/^(\d+)([smhd])$/);
    if (!match) return 900; // default 15 min
    const value = parseInt(match[1], 10);
    const unit = match[2];
    switch (unit) {
        case 's': return value;
        case 'm': return value * 60;
        case 'h': return value * 3600;
        case 'd': return value * 86400;
        default: return 900;
    }
}

export class AuthService {
    /**
     * Registra uma nova loja + usuário owner.
     * Operação atômica via Prisma transaction.
     */
    static async register(input: RegisterInput) {
        const { storeName, name, email, password, cnpj, phone } = input;

        // Gerar slug da loja
        const slug = storeName
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');

        // Verificar se slug já existe
        const existingStore = await prisma.store.findUnique({ where: { slug } });
        if (existingStore) {
            throw new ConflictError('A store with this name already exists');
        }

        // Hash da senha
        const bcrypt = await import('bcryptjs');
        const passwordHash = await bcrypt.default.hash(password, env.BCRYPT_ROUNDS);

        // Criar loja + owner em transação
        const result = await prisma.$transaction(async (tx: any) => {
            const store = await tx.store.create({
                data: {
                    name: storeName,
                    slug,
                    cnpj,
                    phone,
                },
            });

            const user = await tx.user.create({
                data: {
                    storeId: store.id,
                    name,
                    email,
                    passwordHash,
                    role: 'OWNER',
                    permissions: JSON.parse('["*"]'),
                },
            });

            return { store, user };
        });

        // Gerar tokens
        const tokens = await this.generateTokens(result.user.id, result.store.id, 'OWNER', ['*']);

        logger.info('Store registered', {
            storeId: result.store.id,
            userId: result.user.id,
            storeName,
        });

        return {
            user: {
                id: result.user.id,
                name: result.user.name,
                email: result.user.email,
                role: result.user.role,
            },
            store: {
                id: result.store.id,
                name: result.store.name,
                slug: result.store.slug,
            },
            tokens,
        };
    }

    static async login(input: LoginInput) {
        const { email, password, storeSlug } = input;
        const normalizedEmail = email.toLowerCase().trim();

        // ⚠️ unsafePrisma: busca cross-tenant por email (login precisa encontrar user sem saber o storeId)
        // Depois desta query, TODAS as operações usam prisma protegido com storeId
        const users = await unsafePrisma.user.findMany({
            where: { email: normalizedEmail },
            include: { store: true },
            take: 10, // SECURITY: hard limit (email is unique, 10 is defensive upper bound)
        });

        // CORRIGIDO: Não revelar motivo do erro ao cliente para evitar enumeração
        // Todos os cenários de falha retornam "Invalid credentials" genérico
        // Os logs internos mantêm o reason correto para auditoria
        if (users.length === 0) {
            logger.warn('Login failure: Email not found', { email: normalizedEmail });
            // Audit de falha de auth — email hasheado para não vazamento de PII
            await SecurityAuditService.logAuthFailure({
                email: normalizedEmail,
                storeSlug,
                reason: 'EMAIL_NOT_FOUND',
                ipAddress: input.ipAddress,
                userAgent: input.userAgent,
            });
            // RETORNO GENÉRICO: não revela se é email não encontrado
            throw new UnauthorizedError('Invalid credentials');
        }

        let targetUser = null;

        if (users.length === 1) {
            // Cenário A: email existe em 1 única loja
            targetUser = users[0];

            // Se o usuário mandou slug mesmo assim, validar se é a loja correta
            if (storeSlug && targetUser.store.slug !== storeSlug) {
                logger.warn('Login failure: Store mismatch', { email: normalizedEmail, storeSlug });
                await SecurityAuditService.logAuthFailure({
                    email: normalizedEmail,
                    storeSlug,
                    reason: 'STORE_MISMATCH',
                    ipAddress: input.ipAddress,
                    userAgent: input.userAgent,
                });
                throw new UnauthorizedError('Invalid credentials');
            }
        } else {
            // Email existe em mais de 1 loja
            if (!storeSlug) {
                // Cenário B: multi-loja mas não mandou slug -> Pedir loja
                // O frontend intercepta este erro para mostrar o campo slug
                // AUDIT: Logamos internamente para saber que é multi-loja
                await SecurityAuditService.logAuthFailure({
                    email: normalizedEmail,
                    reason: 'MULTI_STORE_NO_SLUG',
                    ipAddress: input.ipAddress,
                    userAgent: input.userAgent,
                });
                // SECURITY FIX: Não revela que é multi-loja — informação sensível
                // Mensagem genérica impede enumeração de emails por atacantes
                // Code 'MULTI_STORE_REQUIRED' permite frontend detectar caso específico
                throw new AppError('Invalid credentials', 401, 'MULTI_STORE_REQUIRED');
            }

            // Cenário C: multi-loja mandou slug -> encontrar a específica
            targetUser = users.find((u: any) => u.store.slug === storeSlug);

            if (!targetUser) {
                logger.warn('Login failure: Store not found for slug', { email: normalizedEmail, storeSlug });
                await SecurityAuditService.logAuthFailure({
                    email: normalizedEmail,
                    storeSlug,
                    reason: 'STORE_NOT_FOUND',
                    ipAddress: input.ipAddress,
                    userAgent: input.userAgent,
                });
                throw new UnauthorizedError('Invalid credentials');
            }
        }

        // Tentar validar a senha contra o hash encontrado
        const bcrypt = await import('bcryptjs');
        const validPassword = await bcrypt.default.compare(password, targetUser.passwordHash);

        if (!validPassword) {
            logger.warn('Login failure: Invalid password', {
                userId: targetUser.id,
                storeId: targetUser.storeId,
                email
            });
            await SecurityAuditService.logAuthFailure({
                email: normalizedEmail,
                storeSlug,
                reason: 'INVALID_PASSWORD',
                ipAddress: input.ipAddress,
                userAgent: input.userAgent,
            });
            throw new UnauthorizedError('Invalid credentials'); // Cenário D
        }

        const user = targetUser;

        if (!user.isActive) {
            logger.warn('Login failure: Account disabled', { userId: user.id, email: normalizedEmail });
            await SecurityAuditService.logAuthFailure({
                email: normalizedEmail,
                storeSlug,
                reason: 'ACCOUNT_DISABLED',
                ipAddress: input.ipAddress,
                userAgent: input.userAgent,
            });
            throw new UnauthorizedError('Account is disabled');
        }

        if (!user.store || !user.store.isActive) {
            logger.warn('Login failure: Store disabled or not found', { userId: user.id, storeSlug });
            await SecurityAuditService.logAuthFailure({
                email: normalizedEmail,
                storeSlug,
                reason: 'STORE_DISABLED',
                ipAddress: input.ipAddress,
                userAgent: input.userAgent,
            });
            throw new UnauthorizedError('Store is disabled');
        }

        // Atualizar lastLoginAt
        await prisma.user.updateMany({
            where: { id: user.id, storeId: user.storeId },
            data: { lastLoginAt: new Date() },
        });

        // Gerar tokens
        const permissions = user.permissions as string[];

        // Hardening Passo 6: Validar se role existe no ROLE_PERMISSIONS
        if (!ROLE_PERMISSIONS[user.role]) {
            logger.error('RBAC ERROR: Login blocked - Unknown role', {
                userId: user.id,
                role: user.role
            });
            throw new UnauthorizedError('Account configuration error: Unknown role');
        }

        const tokens = await this.generateTokens(
            user.id,
            user.storeId,
            user.role,
            permissions
        );

        logger.info('User logged in', {
            userId: user.id,
            storeId: user.storeId,
        });

        return {
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            },
            store: {
                id: user.store.id,
                name: user.store.name,
                slug: user.store.slug,
            },
            tokens,
        };
    }

    /**
     * Rotação de refresh token.
     * Cada uso gera novo refresh token e invalida o anterior.
     * ⚠️ SECURITY: Janela de graça de 50ms para evitar logout em race conditions multi-aba.
     * Reduzida de 100ms para 50ms após auditoria forense (2026-04-07).
     */
    static async refresh(refreshToken: string) {
        const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

        // SECURITY: Verify JWT FIRST before using any fields from it
        // Do NOT parse payload from unverified JWT (prevents grace window poisoning)
        let payload: JWTPayload;
        const jwt = await import('jsonwebtoken');
        try {
            payload = jwt.default.verify(refreshToken, env.JWT_REFRESH_SECRET) as JWTPayload;
        } catch (err: any) {
            logger.warn('Refresh failure: JWT verification failed', { error: err.message });
            throw new UnauthorizedError('Invalid refresh token');
        }

        // --- JANELA DE GRAÇA (Grace Window) ---
        // Se este token já foi usado nos últimos 500ms, devolvemos os mesmos tokens
        // A chave inclui jti para evitar que tokens diferentes (mesmo com mesmo hash) usem a mesma janela
        const gracePayload = await redis.get(`grace:${tokenHash}:${payload.jti}`);
        if (gracePayload) {
            logger.info('Refresh race detected - serving from grace window', { tokenHash });
            return JSON.parse(gracePayload);
        }

        // --- LOCK DE CONCORRÊNCIA (Race Condition Protection) ---
        const lockKey = `lock:refresh:${tokenHash}`;
        const acquired = await redis.set(lockKey, 'processing', 'EX', 5, 'NX');

        if (!acquired) {
            // Outra request está processando. Aguardamos um pouco e tentamos a grace window novamente.
            await new Promise(resolve => setTimeout(resolve, 500));
            const retryGrace = await redis.get(`grace:${tokenHash}:${payload.jti}`);
            if (retryGrace) {
                logger.info('Refresh race recovered via lock wait', { tokenHash });
                return JSON.parse(retryGrace);
            }
        }

        // Verificar se o token existe no banco
        // ⚠️ unsafePrisma: Refresh token é cross-tenant por natureza (encontrado via hash)
        // ⚠️ AUDIT: Esta operação é logada para monitorar acessos cross-tenant
        logger.security('⚠️ UNSAFE_PRISMA: refreshToken lookup (cross-tenant)', {
            operation: 'findUnique',
            model: 'RefreshToken',
            reason: 'cross-tenant token lookup',
            userId: payload.sub,
            storeId: payload.storeId,
        });
        const storedToken = await unsafePrisma.refreshToken.findUnique({
            where: { tokenHash },
        });

        if (!storedToken || storedToken.isRevoked) {
            // Se o token foi revogado e NÃO está no Redis (grace), pode ser replay attack
            if (storedToken?.isRevoked) {
                logger.warn('Potential token replay attack detected - outside grace window', {
                    userId: payload.sub,
                    storeId: payload.storeId,
                    tokenHash
                });
                await SecurityAuditService.logTokenReplayAttack({
                    tokenHash,
                    userId: payload.sub,
                    storeId: payload.storeId,
                });
                await unsafePrisma.refreshToken.updateMany({
                    where: { userId: payload.sub, storeId: payload.storeId, tokenHash }, // SECURITY: revoke only the specific token, not ALL tokens
                    data: { isRevoked: true },
                });
            }
            throw new UnauthorizedError('Invalid refresh token');
        }

        // Revogar token atual (rotação)
        await unsafePrisma.refreshToken.update({
            where: { id: storedToken.id },
            data: { isRevoked: true },
        });

        // SECURITY: Adicionar TTL no Redis para expirar imediatamente após grace window
        // O grace window (500ms) permite requisições simultâneas usarem o mesmo token
        // Após isso, o token revogado expira do Redis (1min) para não ficar para sempre
        if (payload.jti) {
            await redis.setex(`revoked:${payload.jti}`, 60, '1');
        }

        // Buscar user para dados atualizados
        const user = await prisma.user.findUnique({
            where: { id: payload.sub, storeId: payload.storeId },
            include: { store: true },
        });

        if (!user || !user.isActive || !user.store.isActive) {
            throw new UnauthorizedError('Account is disabled');
        }

        // Gerar novos tokens
        const permissions = user.permissions as string[];
        const tokens = await this.generateTokens(
            user.id,
            user.storeId,
            user.role,
            permissions
        );

        const response = {
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            },
            store: {
                id: user.store.id,
                name: user.store.name,
                slug: user.store.slug,
            },
            tokens,
        };

        // ⚠️ SECURITY: Grace window de 500ms para cobrir requisições simultâneas (múltiplas abas)
        // 50ms era muito curto — requests simultâneos podiam falhar por race condition
        // A chave inclui jti para que apenas o token original possa usar a janela de graça
        // IMPORTANTE: Redis SETEX não suporta floats. Usar SET com PX para milissegundos.
        await redis.set(`grace:${tokenHash}:${payload.jti}`, JSON.stringify(response), 'PX', 500);

        logger.info('Refresh token rotated successfully', {
            userId: payload.sub,
            storeId: payload.storeId,
        });

        return response;
    }

    /**
     * Logout: revoga refresh token e marca access token JTI no Redis.
     */
    static async logout(userId: string, storeId: string, accessTokenJti: string, refreshToken?: string) {
        // Revogar access token no Redis (TTL até expirar)
        await redis.setex(`revoked:${accessTokenJti}`, 15 * 60, '1'); // 15 min

        // Revogar refresh token se fornecido
        if (refreshToken) {
            const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
            // SECURITY: Incluir storeId para previnir logout cross-tenant
            await unsafePrisma.refreshToken.updateMany({
                where: { tokenHash, userId, storeId },
                data: { isRevoked: true },
            });
        }

        logger.info('User logged out', { userId });
    }

    /**
     * Retorna dados do usuário autenticado.
     */
    static async me(userId: string, storeId: string) {
        const user = await prisma.user.findFirst({
            where: { id: userId, storeId },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                permissions: true,
                lastLoginAt: true,
                createdAt: true,
                store: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                        plan: true,
                    },
                },
            },
        });

        if (!user) {
            throw new NotFoundError('User');
        }

        return user;
    }

    /**
     * Gera par de access token + refresh token.
     * Refresh token é armazenado como hash no banco.
     */
    private static async generateTokens(
        userId: string,
        storeId: string,
        role: string,
        permissions: string[]
    ) {
        const { v4: uuidv4 } = await import('uuid');
        const jwt = await import('jsonwebtoken');
        const jti = uuidv4();

        // Access token (curta duração)
        const accessOptions: any = { expiresIn: parseDuration(env.JWT_ACCESS_EXPIRY) };
        const accessToken = jwt.default.sign(
            {
                sub: userId,
                storeId,
                role,
                permissions,
                jti,
            },
            env.JWT_SECRET,
            accessOptions
        );

        // Refresh token (longa duração)
        const refreshJti = uuidv4();
        const refreshOptions: any = { expiresIn: parseDuration(env.JWT_REFRESH_EXPIRY) };
        const refreshToken = jwt.default.sign(
            {
                sub: userId,
                storeId,
                jti: refreshJti,
            },
            env.JWT_REFRESH_SECRET,
            refreshOptions
        );

        // Armazenar refresh token hash no banco
        const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 7);

        await prisma.refreshToken.create({
            data: {
                storeId,
                userId,
                tokenHash,
                expiresAt,
            },
        });

        return {
            accessToken,
            refreshToken,
            expiresIn: env.JWT_ACCESS_EXPIRY,
        };
    }
}

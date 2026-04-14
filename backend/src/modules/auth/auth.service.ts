import crypto from 'crypto';
import { prisma } from '../../config/database.js';
import { unsafePrisma } from '../../config/database.js';
import { setRefreshToken, getRefreshToken, revokeRefreshToken } from '../../config/redis.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
    UnauthorizedError,
    ConflictError,
    NotFoundError,
    AppError,
    ForbiddenError,
} from '../../utils/errors.js';
import { ROLE_PERMISSIONS } from '../../config/permissions.js';
import { JWTPayload } from '../../types/index.js';
import { TrialStatus } from '../../types/trial.js';
import { RegisterInput, LoginInput } from './auth.schemas.js';
import { SecurityAuditService } from '../../services/security-audit.service.js';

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

        // Verificar status do trial (email não confirmado bloqueia login)
        if (user.store.trialStatus === TrialStatus.PENDING) {
            logger.warn('Login failure: Email not confirmed', { userId: user.id, email: normalizedEmail });
            await SecurityAuditService.logAuthFailure({
                email: normalizedEmail,
                storeSlug,
                reason: 'EMAIL_NOT_CONFIRMED',
                ipAddress: input.ipAddress,
                userAgent: input.userAgent,
            });
            throw new AppError('Confirme seu e-mail para acessar o sistema.', 403, 'EMAIL_NOT_CONFIRMED');
        }

        // Trial expirado também bloqueia login
        if (user.store.trialStatus === TrialStatus.EXPIRED) {
            logger.warn('Login failure: Trial expired', { userId: user.id, email: normalizedEmail });
            await SecurityAuditService.logAuthFailure({
                email: normalizedEmail,
                storeSlug,
                reason: 'TRIAL_EXPIRED',
                ipAddress: input.ipAddress,
                userAgent: input.userAgent,
            });
            throw new AppError('Seu período de teste encerrou.', 403, 'TRIAL_EXPIRED');
        }

        // Conta cancelada bloqueia login
        if (user.store.trialStatus === TrialStatus.CANCELLED) {
            logger.warn('Login failure: Account cancelled', { userId: user.id, email: normalizedEmail });
            await SecurityAuditService.logAuthFailure({
                email: normalizedEmail,
                storeSlug,
                reason: 'ACCOUNT_CANCELLED',
                ipAddress: input.ipAddress,
                userAgent: input.userAgent,
            });
            throw new AppError('Conta cancelada.', 403, 'ACCOUNT_CANCELLED');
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
     * Full refresh token rotation per OWASP.
     * Validates old token, generates NEW refresh token, revokes old one.
     */
    static async refresh(refreshToken: string) {
        const oldTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

        // Verify JWT first
        let payload: JWTPayload;
        const jwt = await import('jsonwebtoken');
        try {
            payload = jwt.default.verify(refreshToken, env.JWT_REFRESH_SECRET) as JWTPayload;
        } catch (err: any) {
            throw new UnauthorizedError('Invalid refresh token');
        }

        // Check Redis
        const tokenData = await getRefreshToken(oldTokenHash);
        if (!tokenData) {
            throw new UnauthorizedError('Refresh token expired or revoked');
        }
        if (tokenData.revoked) {
            throw new UnauthorizedError('Refresh token has been revoked');
        }

        // Check expiration
        const now = Date.now() / 1000;
        if (payload.exp && payload.exp < now) {
            throw new UnauthorizedError('Refresh token expired');
        }

        // Revoke OLD token FIRST (before generating new one) - proper rotation
        await this.logout(refreshToken);

        // Generate new tokens (access + refresh)
        const newTokens = await this.generateTokens(
            payload.sub,
            tokenData.storeId,
            payload.role,
            payload.permissions || []
        );

        return {
            accessToken: newTokens.accessToken,
            refreshToken: newTokens.refreshToken,
        };
    }

    /**
     * Logout: revoga refresh token no Redis e marca no banco para consistência.
     */
    static async logout(refreshToken: string) {
        if (!refreshToken) return;
        const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

        // Extract storeId from JWT for proper tenant isolation in DB update
        let storeId = 'unknown';
        try {
            const jwt = await import('jsonwebtoken');
            const payload = jwt.default.verify(refreshToken, env.JWT_REFRESH_SECRET) as JWTPayload;
            storeId = payload.storeId;
        } catch {
            // If we can't decode JWT, log warning but continue with revocation
        }

        await revokeRefreshToken(tokenHash);

        // Also mark in DB for consistency - NOW INCLUDES storeId for QUERY_GUARD compliance
        await prisma.refreshToken.updateMany({
            where: { tokenHash, isRevoked: false, storeId },
            data: { isRevoked: true },
        });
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
     * Switch active store for the authenticated user.
     */
    static async switchStore(userId: string, newStoreId: string, oldRefreshToken?: string) {
        // Validate user has access to new store
        const userStore = await prisma.userStore.findFirst({
            where: { userId, storeId: newStoreId },
            include: { store: true, user: true },
        });

        if (!userStore) {
            throw new ForbiddenError('Access denied to this store');
        }

        // Revoke old token FIRST (wait for completion before generating new tokens)
        if (oldRefreshToken) {
            await this.logout(oldRefreshToken);
        }

        // Generate new tokens
        const permissions = userStore.user.permissions as string[];
        const tokens = await this.generateTokens(
            userId,
            newStoreId,
            userStore.user.role,
            permissions
        );

        return {
            user: {
                id: userStore.user.id,
                name: userStore.user.name,
                email: userStore.user.email,
                role: userStore.user.role,
            },
            store: {
                id: userStore.store.id,
                name: userStore.store.name,
                slug: userStore.store.slug,
            },
            tokens,
        };
    }

    /**
     * Returns all stores accessible to the user.
     */
    static async getUserStores(userId: string) {
        const userStores = await prisma.userStore.findMany({
            where: { userId },
            include: { store: true },
        });

        return userStores.map((us: { store: { id: string; name: string; slug: string; plan: string | null } }) => ({
            id: us.store.id,
            name: us.store.name,
            slug: us.store.slug,
            plan: us.store.plan,
        }));
    }

    /**
     * Gera par de access token + refresh token.
     * Refresh token é armazenado no Redis (não no banco).
     */
    private static async generateTokens(
        userId: string,
        storeId: string,
        role: string,
        permissions: string[]
    ) {
        const jwt = await import('jsonwebtoken');
        const jtiAccess = crypto.randomBytes(16).toString('hex');
        const jtiRefresh = crypto.randomBytes(16).toString('hex');

        const accessToken = jwt.default.sign(
            { sub: userId, storeId, role, permissions, jti: jtiAccess },
            env.JWT_SECRET,
            { expiresIn: parseDuration(env.JWT_ACCESS_EXPIRY) }
        );

        const refreshToken = jwt.default.sign(
            { sub: userId, storeId, role, permissions, jti: jtiRefresh },
            env.JWT_REFRESH_SECRET,
            { expiresIn: parseDuration(env.JWT_REFRESH_EXPIRY) }
        );

        // Armazenar refresh token no Redis
        const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 7);

        await setRefreshToken(tokenHash, {
            userId,
            storeId,
            createdAt: new Date(),
            lastUsedAt: new Date(),
            revoked: false,
            expiresAt,
        }, 604800); // 7 days in seconds

        return {
            accessToken,
            refreshToken,
            expiresIn: env.JWT_ACCESS_EXPIRY,
        };
    }
}

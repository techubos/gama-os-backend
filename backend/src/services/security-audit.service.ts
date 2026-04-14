import { prisma } from '../config/database.js';
import { logger } from '../config/logger.js';
import crypto from 'crypto';
import { SecurityEventType } from '@prisma/client';

/**
 * SecurityAuditService — Para eventos de segurança cross-tenant.
 *
 * DIFFERENÇA de AuditService:
 * - AuditService requer storeId/userId válido (foreign key)
 * - SecurityAuditService NÃO requer — para eventos onde não há usuário autenticado
 *   (tentativas de login falhadas, ataques de token replay, etc.)
 *
 * NUNCA usar para operações normais — apenas segurança.
 */
export class SecurityAuditService {
    static async logAuthFailure(params: {
        email: string;
        storeSlug?: string;
        reason: 'EMAIL_NOT_FOUND' | 'INVALID_PASSWORD' | 'ACCOUNT_DISABLED' | 'STORE_DISABLED' | 'MULTI_STORE_NO_SLUG' | 'STORE_MISMATCH' | 'STORE_NOT_FOUND' | 'EMAIL_NOT_CONFIRMED' | 'TRIAL_EXPIRED' | 'ACCOUNT_CANCELLED';
        ipAddress?: string;
        userAgent?: string;
        metadata?: Record<string, unknown>;
    }): Promise<void> {
        try {
            // Hash do email para não armazenar PII no banco
            const emailHash = hashString(params.email.toLowerCase().trim());

            await prisma.securityEvent.create({
                data: {
                    eventType: SecurityEventType.AUTH_FAILURE,
                    emailHash,
                    storeSlug: params.storeSlug || null,
                    reason: params.reason,
                    ipAddress: params.ipAddress || null,
                    userAgent: params.userAgent || null,
                    metadata: params.metadata as object || null,
                },
            });

            logger.security('Auth failure logged', {
                reason: params.reason,
                emailHash,
                storeSlug: params.storeSlug,
                ip: params.ipAddress,
            });
        } catch (error) {
            // Security audit NUNCA pode derrubar a operação principal
            logger.error('Failed to create security event audit log', {
                error: error instanceof Error ? error.message : 'Unknown error',
                reason: params.reason,
            });
        }
    }

    static async logTokenReplayAttack(params: {
        tokenHash: string;
        userId?: string;
        storeId?: string;
        ipAddress?: string;
        userAgent?: string;
    }): Promise<void> {
        try {
            await prisma.securityEvent.create({
                data: {
                    eventType: SecurityEventType.TOKEN_REPLAY_SUSPECTED,
                    tokenHash: hashString(params.tokenHash),
                    userId: params.userId || null,
                    storeId: params.storeId || null,
                    ipAddress: params.ipAddress || null,
                    userAgent: params.userAgent || null,
                },
            });

            logger.security('Token replay attack detected', {
                tokenHash: hashString(params.tokenHash),
                userId: params.userId,
                storeId: params.storeId,
                ip: params.ipAddress,
            });
        } catch (error) {
            logger.error('Failed to log token replay attack', {
                error: error instanceof Error ? error.message : 'Unknown error',
            });
        }
    }

    static async logBruteForceDetection(params: {
        ipAddress: string;
        emailHash: string;
        attemptCount: number;
        windowMinutes: number;
    }): Promise<void> {
        try {
            await prisma.securityEvent.create({
                data: {
                    eventType: SecurityEventType.BRUTE_FORCE_DETECTED,
                    emailHash: params.emailHash,
                    reason: `Detected ${params.attemptCount} attempts in ${params.windowMinutes} minutes`,
                    ipAddress: params.ipAddress,
                    metadata: { attemptCount: params.attemptCount, windowMinutes: params.windowMinutes },
                },
            });

            logger.security('Brute force attack detected', {
                ip: params.ipAddress,
                attemptCount: params.attemptCount,
                windowMinutes: params.windowMinutes,
            });
        } catch (error) {
            logger.error('Failed to log brute force detection', {
                error: error instanceof Error ? error.message : 'Unknown error',
            });
        }
    }

    /**
     * Log de ações administrativas (super-admin).
     * Usa SUSPICIOUS_ACTIVITY como event type genérico.
     */
    static async logAdminAction(params: {
        adminUserId: string;
        adminEmail?: string;
        action: string;
        targetType: 'TrialLead' | 'Store' | 'Subscription' | 'User';
        targetId?: string;
        storeSlug?: string;
        reason?: string;
        ipAddress?: string;
        userAgent?: string;
        metadata?: Record<string, unknown>;
    }): Promise<void> {
        try {
            const emailHash = params.adminEmail
                ? hashString(params.adminEmail.toLowerCase().trim())
                : null;

            await prisma.securityEvent.create({
                data: {
                    eventType: SecurityEventType.SUSPICIOUS_ACTIVITY,
                    emailHash,
                    storeSlug: params.storeSlug || null,
                    reason: params.action,
                    ipAddress: params.ipAddress || null,
                    userAgent: params.userAgent || null,
                    metadata: {
                        action: params.action,
                        targetType: params.targetType,
                        targetId: params.targetId,
                        reason: params.reason,
                        ...(params.metadata || {}),
                    },
                },
            });

            logger.security('Admin action logged', {
                adminUserId: params.adminUserId,
                action: params.action,
                targetType: params.targetType,
                targetId: params.targetId,
                ip: params.ipAddress,
            });
        } catch (error) {
            // Security audit NUNCA pode derrubar a operação principal
            logger.error('Failed to log admin action', {
                error: error instanceof Error ? error.message : 'Unknown error',
                action: params.action,
            });
        }
    }
}

/**
 * Hash simples para evitar armazenar PII (emails) em claro.
 * Usa SHA-256 truncado — não é criptografia, apenas pseudonimização.
 */
function hashString(input: string): string {
    return crypto.createHash('sha256').update(input).digest('hex').substring(0, 16);
}

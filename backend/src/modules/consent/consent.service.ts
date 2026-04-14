import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';

export class ConsentService {
    static async recordConsent(
        userId: string,
        consentType: 'TERMS_OF_USE' | 'PRIVACY_POLICY' | 'MARKETING',
        ipAddress?: string,
        userAgent?: string
    ) {
        const version = '1.0';
        return prisma.consentLog.create({
            data: { userId, consentType, ipAddress, userAgent, version },
        });
    }

    /**
     * CRITICAL 6: Added authorization check to prevent horizontal privilege escalation.
     * The requestingUserId must match the requested userId or have admin permissions.
     */
    static async getUserConsents(requestingUserId: string, requestedUserId: string) {
        // CRITICAL 6: Authorization check - user can only access their own consents
        if (requestedUserId !== requestingUserId) {
            // Check if requesting user has admin permissions
            const user = await prisma.user.findUnique({
                where: { id: requestingUserId },
                select: { role: true },
            });

            if (!user || user.role !== 'ADMIN') {
                throw new AppError('Acesso negado', 403, 'FORBIDDEN');
            }
        }

        return prisma.consentLog.findMany({
            where: { userId: requestedUserId },
            orderBy: { grantedAt: 'desc' },
        });
    }
}

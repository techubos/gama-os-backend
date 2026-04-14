import { prisma } from '../../config/database.js';
import { logger } from '../../config/logger.js';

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

    static async getUserConsents(userId: string) {
        return prisma.consentLog.findMany({
            where: { userId },
            orderBy: { grantedAt: 'desc' },
        });
    }
}

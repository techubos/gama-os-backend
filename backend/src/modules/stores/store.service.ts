import { prisma } from '../../config/database.js';
import { NotFoundError } from '../../utils/errors.js';
import { StoreCacheService } from '../../cache/store-cache.service.js';

// Allowed settings keys to prevent arbitrary JSON injection
const ALLOWED_SETTINGS_KEYS = [
    'os_terms',
    'warranty_terms',
    'sale_terms',
    'business_hours',
    'address',
    'phone',
    'whatsapp',
    'email',
    'social_media',
    'theme',
    'logo_url',
    'banner_url',
    'custom_fields',
];

function sanitizeSettings(input: any): any {
    if (!input || typeof input !== 'object') {
        return {};
    }

    const sanitized: any = {};
    for (const key of Object.keys(input)) {
        if (ALLOWED_SETTINGS_KEYS.includes(key)) {
            sanitized[key] = input[key];
        }
        // Reject any key not in allowed list
    }
    return sanitized;
}

export class StoreService {
    static async getSettings(storeId: string) {
        // Cache Check
        const cachedSettings = await StoreCacheService.get(storeId, 'settings');
        if (cachedSettings) {
            return cachedSettings;
        }

        const store = await prisma.store.findUnique({
            where: { id: storeId },
            select: { settings: true }
        });

        if (!store) {
            throw new NotFoundError('Loja não encontrada');
        }

        const settings = store.settings || {};

        // Save to cache
        await StoreCacheService.set(storeId, 'settings', settings);

        return settings;
    }

    static async updateSettings(storeId: string, settings: any) {
        const store = await prisma.store.findUnique({
            where: { id: storeId },
            select: { settings: true }
        });

        if (!store) {
            throw new NotFoundError('Loja não encontrada');
        }

        // Settings injection prevention: validate keys against allowed schema
        const sanitizedInput = sanitizeSettings(settings);
        const currentSettings = (store.settings as any) || {};
        const newSettings = { ...currentSettings, ...sanitizedInput };

        const updatedStore = await prisma.store.update({
            where: { id: storeId },
            data: { settings: newSettings }
        });

        // Invalidate cache immediately after update
        await StoreCacheService.invalidate(storeId, 'settings');

        return updatedStore;
    }

    /**
     * Get specifically legal terms for printing
     */
    static async getLegalTerms(storeId: string) {
        const settings: any = await this.getSettings(storeId);
        return {
            os_terms: settings.os_terms || "O cliente declara que o aparelho está sendo entregue nas condições relatadas. Aparelhos não retirados em 90 dias serão considerados abandonados.",
            warranty_terms: settings.warranty_terms || "Garantia de 90 dias exclusiva para o componente reparado.",
            sale_terms: settings.sale_terms || "Guarde este comprovante para sua garantia."
        };
    }

    /**
     * Get active payment methods and configured card machine fees
     */
    static async getPaymentMethods(storeId: string) {
        const machines = await prisma.cardMachine.findMany({
            where: { storeId, isActive: true },
            take: 100,
            select: {
                id: true,
                name: true,
                debitFee: true,
                credit1xFee: true,
                installmentFees: true,
                fixedFee: true,
                hasAutoAdvance: true,
                advanceFee: true
            }
        });

        // Formas fixas do sistema
        const baseMethods = [
            { key: 'CASH', label: 'Dinheiro', icon: 'money' },
            { key: 'PIX', label: 'PIX', icon: 'pix' },
            { key: 'BANK_TRANSFER', label: 'Transferência', icon: 'transfer' },
            { key: 'OTHER', label: 'Crédito Loja', icon: 'store' },
        ];

        const cardMethods = [
            { key: 'DEBIT_CARD', label: 'Débito', icon: 'debit' },
            { key: 'CREDIT_CARD', label: 'Crédito', icon: 'credit' },
        ];

        return {
            baseMethods,
            cardMethods,
            machines: machines.map((m: any) => ({
                ...m,
                debitFee: Number(m.debitFee),
                credit1xFee: Number(m.credit1xFee),
                advanceFee: Number(m.advanceFee)
            }))
        };
    }
}

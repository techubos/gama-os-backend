import { prisma, Prisma } from '../../config/database.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { StoreCacheService } from '../../cache/store-cache.service.js';
import { AuditService } from '../../services/audit-service.js';
import { updateStoreSettingsSchema, StoreSettingsInput } from './store.schemas.js';

// ============================================================
// CONSTANTS
// ============================================================

// Campos do store (não do settings) que podem ser atualizados via settings
const STORE_DIRECT_FIELDS = ['name', 'cnpj', 'phone'] as const;

export class StoreService {
    // ============================================================
    // STORE SETTINGS
    // ============================================================

    static async getSettings(storeId: string) {
        // Cache Check
        const cachedSettings = await StoreCacheService.get(storeId, 'settings');
        if (cachedSettings) {
            return cachedSettings;
        }

        const store = await prisma.store.findUnique({
            where: { id: storeId },
            select: {
                settings: true,
                name: true,
                cnpj: true,
                phone: true,
            }
        });

        if (!store) {
            throw new NotFoundError('Loja não encontrada');
        }

        // Mesclar settings com campos diretos do store
        const settings = {
            ...(store.settings as Record<string, unknown> || {}),
            // Campos que vivem no store (não em settings) mas expomos via settings API
            storeName: store.name,
            storeCnpj: store.cnpj,
            storePhone: store.phone,
        };

        // Save to cache
        await StoreCacheService.set(storeId, 'settings', settings);

        return settings;
    }

    static async updateSettings(storeId: string, input: unknown, userId?: string) {
        // 1. Validar input com Zod
        const parsed = updateStoreSettingsSchema.safeParse(input);
        if (!parsed.success) {
            const errors = parsed.error.flatten().fieldErrors;
            const message = Object.entries(errors)
                .map(([field, msgs]) => `${field}: ${(msgs as string[]).join(', ')}`)
                .join('; ');
            throw new Error(message || 'Dados de configuração inválidos');
        }

        const data = parsed.data;

        // 2. Separar campos do store vs settings
        const storeFields: Partial<{ name: string; cnpj: string; phone: string }> = {};
        const settingsUpdates: Record<string, unknown> = {};

        if (data.storeName !== undefined) {
            storeFields.name = data.storeName;
        }
        if (data.storeCnpj != null && data.storeCnpj !== '') {
            storeFields.cnpj = data.storeCnpj;
        }
        if (data.storePhone != null && data.storePhone !== '') {
            storeFields.phone = data.storePhone;
        }

        // O resto vai para settings JSON (excluindo campos de store)
        const STORE_FIELD_KEYS = ['storeName', 'storeCnpj', 'storePhone'];
        for (const [key, value] of Object.entries(data)) {
            if (value !== undefined && !STORE_FIELD_KEYS.includes(key)) {
                settingsUpdates[key] = value;
            }
        }

        // SECURITY: Validate settings size to prevent DoS via huge JSON blobs
        const settingsSize = Buffer.byteLength(JSON.stringify(settingsUpdates), 'utf8');
        if (settingsSize > 100 * 1024) { // 100KB max
            throw new AppError('Settings demasiado grandes (máximo 100KB)', 400, 'SETTINGS_TOO_LARGE');
        }

        // 4. Atualizar store e settings atomica
        await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
            // SECURITY: Move read inside transaction to prevent TOCTOU race
            const currentStore = await tx.store.findUnique({
                where: { id: storeId },
                select: { settings: true }
            });
            if (!currentStore) {
                throw new NotFoundError('Loja não encontrada');
            }

            const currentSettings = (currentStore.settings as Record<string, unknown>) || {};
            const newSettings = { ...currentSettings, ...settingsUpdates };

            if (Object.keys(storeFields).length > 0) {
                await tx.store.update({
                    where: { id: storeId },
                    data: storeFields,
                });
            }

            if (Object.keys(settingsUpdates).length > 0) {
                await tx.store.update({
                    where: { id: storeId },
                    data: { settings: newSettings as Prisma.InputJsonValue },
                });
            }
        });

        // 5. Audit log
        if (userId && Object.keys(settingsUpdates).length > 0) {
            await AuditService.log({
                storeId,
                userId,
                module: 'STORES',
                action: 'STORE_SETTINGS_UPDATED',
                recordType: 'Store',
                recordId: storeId,
                newData: settingsUpdates as unknown as object,
                riskLevel: 'LOW',
            });
        }

        // 6. Invalidar cache
        await StoreCacheService.invalidate(storeId, 'settings');

        return { success: true, updated: { ...storeFields, ...settingsUpdates } };
    }

    // ============================================================
    // STORE INFO (basic read)
    // ============================================================

    static async getStoreInfo(storeId: string) {
        const store = await prisma.store.findUnique({
            where: { id: storeId },
            select: {
                id: true,
                name: true,
                slug: true,
                cnpj: true,
                phone: true,
                address: true,
                settings: true,
            }
        });
        if (!store) {
            throw new NotFoundError('Loja não encontrada');
        }
        return store;
    }

    // ============================================================
    // LEGAL TERMS
    // ============================================================

    static async getLegalTerms(storeId: string) {
        const settings = await this.getSettings(storeId) as Record<string, unknown>;
        return {
            os_terms: settings.os_terms as string || "O cliente declara que o aparelho está sendo entregue nas condições relatadas. Aparelhos não retirados em 90 dias serão considerados abandonados.",
            warranty_terms: settings.warranty_terms as string || "Garantia de 90 dias exclusiva para o componente reparado.",
            sale_terms: settings.sale_terms as string || "Guarde este comprovante para sua garantia."
        };
    }

    // ============================================================
    // PAYMENT METHODS
    // ============================================================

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
            machines: machines.map((m: typeof machines[number]) => ({
                ...m,
                debitFee: Number(m.debitFee),
                credit1xFee: Number(m.credit1xFee),
                advanceFee: Number(m.advanceFee)
            }))
        };
    }
}

import { prisma } from '../../config/database.js';
import { NotFoundError } from '../../utils/errors.js';

export interface PrintConfigData {
    docType: string;
    name?: string;
    model?: string;
    format?: string;
    showQRCode?: boolean;
    includeTerms?: boolean;
    terms?: string;
    logoUrl?: string;
    whatsapp?: string;
    instagram?: string;
    email?: string;
    address?: string;
    cnpj?: string;
}

export class PrintConfigService {
    static async upsertConfig(storeId: string, data: PrintConfigData) {
        const { docType, ...rest } = data;

        return await prisma.printConfig.upsert({
            where: {
                storeId_docType: {
                    storeId,
                    docType
                }
            },
            update: rest,
            create: {
                storeId,
                docType,
                ...rest
            }
        });
    }

    static async getConfig(storeId: string, docType: string) {
        const config = await prisma.printConfig.findUnique({
            where: {
                storeId_docType: {
                    storeId,
                    docType
                }
            }
        });

        // Se não existir, tenta pegar as configurações globais de outra config da mesma loja
        if (!config) {
            const globalInfo = await prisma.printConfig.findFirst({
                where: { storeId },
                select: {
                    name: true,
                    logoUrl: true,
                    whatsapp: true,
                    instagram: true,
                    email: true,
                    address: true,
                    cnpj: true
                }
            });

            // Se não encontrou nenhuma config, busca direto da tabela Store
            let storeInfo = globalInfo;
            if (!storeInfo) {
                const store = await prisma.store.findUnique({
                    where: { id: storeId },
                    select: {
                        name: true,
                        cnpj: true,
                        phone: true,
                        address: true
                    }
                });
                if (store) {
                    const addr = store.address as any;
                    const addressStr = addr ? `${addr.street || ''}, ${addr.number || ''} - ${addr.neighborhood || ''}, ${addr.city || ''}/${addr.state || ''}` : null;

                    storeInfo = {
                        name: store.name,
                        logoUrl: null,
                        whatsapp: store.phone,
                        instagram: null,
                        email: null,
                        address: addressStr,
                        cnpj: store.cnpj
                    } as any;
                }
            }

            return {
                id: 'default-' + docType,
                storeId,
                docType,
                model: 'classic',
                format: 'A4',
                showQRCode: true,
                includeTerms: true,
                terms: null,
                name: storeInfo?.name || null,
                logoUrl: storeInfo?.logoUrl || null,
                whatsapp: storeInfo?.whatsapp || null,
                instagram: storeInfo?.instagram || null,
                email: storeInfo?.email || null,
                address: storeInfo?.address || null,
                cnpj: storeInfo?.cnpj || null,
                createdAt: new Date(),
                updatedAt: new Date()
            };
        }

        return config;
    }

    static async getAllConfigs(storeId: string) {
        const configs = await prisma.printConfig.findMany({
            where: { storeId },
            take: 100
        });

        // Tipos que o frontend exibe e precisam de fallback para não travar a UI
        const essentialTypes = [
            'os_entrada', 'os_garantia', 'venda_pdv', 'venda_aparelho',
            'termo_compra', 'os_orcamento', 'os_entrega', 'termo_troca',
            'movimentacao_estoque', 'lista_compras'
        ];

        const existingTypes = new Set(configs.map((c: any) => c.docType));
        const finalConfigs = [...configs];

        for (const type of essentialTypes) {
            if (!existingTypes.has(type)) {
                const fallback = await this.getConfig(storeId, type);
                finalConfigs.push(fallback as any);
            }
        }

        return finalConfigs;
    }

    static async updateGlobalInfo(storeId: string, data: Partial<PrintConfigData>) {
        const { docType, ...globalData } = data;

        // Atualiza todas as configurações da loja com os novos dados globais
        // para manter sincronizado (ou poderíamos ter uma tabela separada, 
        // mas PrintConfig já tem esses campos por conveniência de denormalização)
        return await prisma.printConfig.updateMany({
            where: { storeId },
            data: globalData
        });
    }
}

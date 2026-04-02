import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/errors.js';
import { GoalService } from './goal.service.js';

export class TeamService {
    /**
     * Retorna o ranking de times baseado no faturamento.
     */
    static async getRanking(storeId: string, month: string) {
        return await GoalService.getTeamRanking(storeId, month);
    }
    /**
     * Cria um novo time na loja.
     */
    static async create(storeId: string, data: { name: string, leaderId?: string }) {
        return await prisma.team.create({
            data: {
                storeId,
                name: data.name,
                leaderId: data.leaderId,
                isActive: true
            }
        });
    }

    /**
     * Lista todos os times de uma loja (apenas membros ativos na contagem).
     */
    static async list(storeId: string) {
        return await prisma.team.findMany({
            where: { storeId, isActive: true },
            include: {
                _count: {
                    select: { 
                        members: {
                            where: { leftAt: null }
                        }
                    }
                }
            },
            orderBy: { name: 'asc' }
        });
    }

    /**
     * Retorna detalhes de um time e seus membros ATIVOS.
     * SECURITY FIX: Adicionado storeId para prevenir acesso cross-tenant
     */
    static async getById(storeId: string, teamId: string) {
        const team = await prisma.team.findUnique({
            where: { id: teamId, storeId },  // ✅ storeId impede acesso cross-tenant
            include: {
                members: {
                    where: { leftAt: null },
                    include: {
                        user: {
                            select: { id: true, name: true, role: true, photo: true }
                        }
                    }
                }
            }
        });

        if (!team) throw new AppError('Time não encontrado', 404);
        return team;
    }

    /**
     * Adiciona um membro ao time com governança histórica.
     * Fecha qualquer vínculo ativo anterior antes de criar o novo.
     * SECURITY FIX: storeId no findUnique para prevenir acesso cross-tenant
     */
    static async addMember(storeId: string, teamId: string, userId: string) {
        // SECURITY FIX: Query com storeId diretamente - elimina necessidade de validação manual
        const team = await prisma.team.findUnique({ 
            where: { id: teamId, storeId }  // ✅ storeId impede acesso a time de outra loja
        });
        if (!team) {
            throw new AppError('Time não encontrado ou inválido para esta loja', 404);
        }

        // 1. Fechar qualquer vínculo ativo anterior deste usuário nesta LOJA
        await prisma.teamMember.updateMany({
            where: {
                userId,
                leftAt: null,
                team: { storeId }
            },
            data: {
                leftAt: new Date()
            }
        });

        // 2. Criar novo vínculo (o histórico do anterior foi preservado via leftAt)
        return await prisma.teamMember.create({
            data: {
                teamId,
                userId
            }
        });
    }

    /**
     * Remove um membro do time (Soft Leave).
     * SECURITY FIX: Adicionado storeId para prevenir remoção cross-tenant
     */
    static async removeMember(storeId: string, teamId: string, userId: string) {
        // Primeiro valida que o time pertence à loja
        const team = await prisma.team.findUnique({
            where: { id: teamId, storeId }  // ✅ Valida ownership antes de modificar
        });
        if (!team) {
            throw new AppError('Time não encontrado ou inválido para esta loja', 404);
        }

        return await prisma.teamMember.updateMany({
            where: {
                teamId,
                userId,
                leftAt: null
            },
            data: {
                leftAt: new Date()
            }
        });
    }

    /**
     * Atualiza dados do time (nome, líder, status).
     * SECURITY FIX: Adicionado storeId para prevenir modificação cross-tenant
     */
    static async update(storeId: string, teamId: string, data: { name?: string, leaderId?: string, isActive?: boolean }) {
        return await prisma.team.update({
            where: { id: teamId, storeId },  // ✅ storeId impede modificação de time de outra loja
            data
        });
    }
}

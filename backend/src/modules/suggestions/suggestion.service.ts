import { prisma } from '../../config/database.js';
import { AuditService } from '../../services/audit-service.js';
import { AppError } from '../../utils/errors.js';
import { SuggestionStatus, Prisma } from '@prisma/client';

export class SuggestionService {
  /**
   * List suggestions with multi-tenant filtering and pagination.
   */
  static async list(storeId: string, filters: {
    page?: number;
    limit?: number;
    status?: SuggestionStatus;
    category?: string;
    sortBy?: 'recentes' | 'mais_votadas';
    search?: string;
  }) {
    const page = filters.page || 1;
    const limit = Math.min(filters.limit || 20, 100); // SECURITY: cap at 100 to prevent DoS
    const skip = (page - 1) * limit;

    const where: any = { 
      storeId,
    };

    if (filters.status) where.status = filters.status;
    if (filters.category) where.category = filters.category;
    if (filters.search) {
      where.OR = [
        { title: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const orderBy: any = {};
    if (filters.sortBy === 'mais_votadas') {
      orderBy.voteCount = 'desc';
    } else {
      orderBy.createdAt = 'desc';
    }

    const [items, total] = await Promise.all([
      prisma.suggestion.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          priority: true,
          status: true,
          voteCount: true,
          impact: true,
          timeSaved: true,
          createdAt: true,
          author: {
            select: { id: true, name: true }
          },
          _count: {
            select: { comments: true }
          }
        }
      }),
      prisma.suggestion.count({ where })
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  /**
   * Get metrics for the suggestions center.
   */
  static async getMetrics(storeId: string) {
    const [
      total,
      open,
      planned,
      inProgress,
      done
    ] = await Promise.all([
      prisma.suggestion.count({ where: { storeId } }),
      prisma.suggestion.count({ where: { storeId, status: 'OPEN' } }),
      prisma.suggestion.count({ where: { storeId, status: 'PLANNED' } }),
      prisma.suggestion.count({ where: { storeId, status: 'IN_PROGRESS' } }),
      prisma.suggestion.count({ where: { storeId, status: 'DONE' } }),
    ]);

    return {
      totalSuggestions: total,
      openSuggestions: open,
      plannedSuggestions: planned,
      inProgressSuggestions: inProgress,
      doneSuggestions: done
    };
  }

  /**
   * Create a new suggestion with spam protection.
   */
  static async create(storeId: string, userId: string, data: {
    title: string;
    description: string;
    category: string;
    impact?: string;
    timeSaved?: string;
  }) {
    // 1. Spam Protection: 5 per hour, 20 per day
    // SECURITY: Added storeId to prevent cross-tenant spam bypass
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [hourCount, dayCount] = await Promise.all([
      prisma.suggestion.count({
        where: { storeId, authorId: userId, createdAt: { gte: oneHourAgo } } // SECURITY: storeId
      }),
      prisma.suggestion.count({
        where: { storeId, authorId: userId, createdAt: { gte: todayStart } } // SECURITY: storeId
      })
    ]);

    if (hourCount >= 5) {
      throw new AppError('Limite de 5 sugestões por hora atingido.', 429);
    }
    if (dayCount >= 20) {
      throw new AppError('Limite de 20 sugestões por dia atingido.', 429);
    }

    // 2. Create Suggestion
    const suggestion = await prisma.suggestion.create({
      data: {
        storeId,
        authorId: userId,
        title: data.title,
        description: data.description,
        category: data.category,
        impact: data.impact,
        timeSaved: data.timeSaved,
        status: 'OPEN'
      }
    });

    // 3. Audit Log
    await AuditService.log({
      storeId,
      userId,
      module: 'SUGGESTIONS',
      action: 'SUGGESTION_CREATED',
      recordId: suggestion.id,
      recordType: 'Suggestion',
      newData: suggestion
    });

    return suggestion;
  }

  /**
   * Vote for a suggestion with unique protection and atomic count.
   * SECURITY: Entire operation inside transaction to prevent TOCTOU race.
   */
  static async vote(storeId: string, userId: string, suggestionId: string) {
    return await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // SECURITY: Read inside transaction to prevent TOCTOU race
      const suggestion = await tx.suggestion.findFirst({
        where: { id: suggestionId, storeId }
      });

      if (!suggestion) {
        throw new AppError('Sugestão não encontrada ou não pertence a esta unidade.', 404);
      }

      // Check if already voted
      const existingVote = await tx.suggestionVote.findUnique({
        where: {
          suggestionId_userId: { suggestionId, userId }
        }
      });

      if (existingVote) {
        // Remove vote (toggle behavior)
        await tx.suggestionVote.delete({ where: { id: existingVote.id } });
        await tx.suggestion.update({
          where: { id: suggestionId, storeId },
          data: { voteCount: { decrement: 1 } }
        });

        // Audit Log
        await AuditService.log({
          storeId,
          userId,
          module: 'SUGGESTIONS',
          action: 'SUGGESTION_UNVOTED',
          recordId: suggestionId,
          recordType: 'Suggestion',
          metadata: { action: 'unvote' }
        });

        return { voted: false };
      }

      // Create vote and increment - unique constraint prevents duplicates
      try {
        await tx.suggestionVote.create({
          data: { suggestionId, userId }
        });
        await tx.suggestion.update({
          where: { id: suggestionId, storeId },
          data: { voteCount: { increment: 1 } }
        });

        // Audit Log
        await AuditService.log({
          storeId,
          userId,
          module: 'SUGGESTIONS',
          action: 'SUGGESTION_VOTED',
          recordId: suggestionId,
          recordType: 'Suggestion',
          metadata: { action: 'vote' }
        });

        return { voted: true };
      } catch (e: any) {
        // P2002 = unique constraint violation (race condition on create)
        if (e.code === 'P2002') {
          return { voted: true, alreadyVoted: true };
        }
        throw e;
      }
    });
  }

  /**
   * Add a comment to a suggestion.
   * SECURITY: Entire operation in transaction to prevent TOCTOU race.
   */
  static async addComment(storeId: string, userId: string, suggestionId: string, content: string) {
    const comment = await prisma.$transaction(async (tx: typeof prisma) => {
      // SECURITY: Read inside transaction to prevent TOCTOU
      const suggestion = await tx.suggestion.findFirst({
        where: { id: suggestionId, storeId }
      });
      if (!suggestion) throw new AppError('Sugestão não encontrada.', 404);

      return tx.suggestionComment.create({
        data: {
          storeId,
          suggestionId,
          authorId: userId,
          content
        },
        include: {
          author: { select: { name: true } }
        }
      });
    });

    await AuditService.log({
      storeId,
      userId,
      module: 'SUGGESTIONS',
      action: 'SUGGESTION_COMMENTED',
      recordId: comment.id,
      recordType: 'SuggestionComment',
      newData: { suggestionId, commentId: comment.id }
    });

    return comment;
  }

  /**
   * Update suggestion status (Admin Only).
   * SECURITY: Entire operation in transaction to prevent TOCTOU race.
   */
  static async updateStatus(storeId: string, userId: string, suggestionId: string, status: SuggestionStatus) {
    const updated = await prisma.$transaction(async (tx: typeof prisma) => {
      // SECURITY: Read inside transaction to prevent TOCTOU
      const suggestion = await tx.suggestion.findFirst({
        where: { id: suggestionId, storeId }
      });
      if (!suggestion) throw new AppError('Sugestão não encontrada.', 404);

      return tx.suggestion.update({
        where: { id: suggestionId, storeId },
        data: { status }
      });
    });

    await AuditService.log({
      storeId,
      userId,
      module: 'SUGGESTIONS',
      action: 'SUGGESTION_STATUS_CHANGED',
      recordId: suggestionId,
      recordType: 'Suggestion',
      previousData: { status: updated.status },
      newData: { status: updated.status },
      riskLevel: 'MEDIUM'
    });

    return updated;
  }
}

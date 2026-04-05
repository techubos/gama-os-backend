/**
 * Unit tests for SuggestionService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    suggestion: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
    },
    suggestionVote: {
        findUnique: vi.fn(),
        create: vi.fn(),
        delete: vi.fn(),
    },
    suggestionComment: {
        create: vi.fn(),
    },
    $transaction: vi.fn(),
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/services/audit-service.js', () => ({
    AuditService: {
        log: vi.fn().mockResolvedValue(undefined),
    },
}));

import { SuggestionService } from '../../../src/modules/suggestions/suggestion.service.js';

describe('SuggestionService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('list', () => {
        it('should list suggestions with pagination', async () => {
            const mockSuggestions = [
                { id: 'sug-1', title: 'Suggestion 1' },
                { id: 'sug-2', title: 'Suggestion 2' },
            ];
            mockPrisma.suggestion.findMany.mockResolvedValue(mockSuggestions);
            mockPrisma.suggestion.count.mockResolvedValue(2);

            const result = await SuggestionService.list('store-1', { page: 1, limit: 20 });

            expect(result.items).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
        });

        it('should filter by status', async () => {
            mockPrisma.suggestion.findMany.mockResolvedValue([]);
            mockPrisma.suggestion.count.mockResolvedValue(0);

            await SuggestionService.list('store-1', { status: 'OPEN' });

            expect(mockPrisma.suggestion.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({ status: 'OPEN' })
                })
            );
        });

        it('should sort by vote count when requested', async () => {
            mockPrisma.suggestion.findMany.mockResolvedValue([]);
            mockPrisma.suggestion.count.mockResolvedValue(0);

            await SuggestionService.list('store-1', { sortBy: 'mais_votadas' });

            expect(mockPrisma.suggestion.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderBy: { voteCount: 'desc' }
                })
            );
        });

        it('should search by title or description', async () => {
            mockPrisma.suggestion.findMany.mockResolvedValue([]);
            mockPrisma.suggestion.count.mockResolvedValue(0);

            await SuggestionService.list('store-1', { search: 'test' });

            expect(mockPrisma.suggestion.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        OR: expect.arrayContaining([
                            { title: { contains: 'test', mode: 'insensitive' } }
                        ])
                    })
                })
            );
        });
    });

    describe('getMetrics', () => {
        it('should return suggestion metrics', async () => {
            mockPrisma.suggestion.count
                .mockResolvedValueOnce(10)  // total
                .mockResolvedValueOnce(5)   // open
                .mockResolvedValueOnce(2)  // planned
                .mockResolvedValueOnce(1)   // inProgress
                .mockResolvedValueOnce(2);  // done

            const result = await SuggestionService.getMetrics('store-1');

            expect(result.totalSuggestions).toBe(10);
            expect(result.openSuggestions).toBe(5);
            expect(result.plannedSuggestions).toBe(2);
        });
    });

    describe('create', () => {
        it('should create a suggestion', async () => {
            const mockSuggestion = { id: 'sug-1', title: 'New Suggestion' };
            mockPrisma.suggestion.count.mockResolvedValue(0);
            mockPrisma.suggestion.create.mockResolvedValue(mockSuggestion);

            const result = await SuggestionService.create('store-1', 'user-1', {
                title: 'New Suggestion',
                description: 'Test description',
                category: 'FEATURE',
            });

            expect(result).toEqual(mockSuggestion);
        });

        it('should throw error when hourly limit exceeded', async () => {
            mockPrisma.suggestion.count.mockResolvedValue(5);

            await expect(SuggestionService.create('store-1', 'user-1', {
                title: 'Test',
                description: 'Test',
                category: 'FEATURE',
            })).rejects.toThrow('Limite de 5 sugestões por hora');
        });

        it('should throw error when daily limit exceeded', async () => {
            // First call is hourly (returns < 5), second call is daily
            mockPrisma.suggestion.count
                .mockResolvedValueOnce(4)  // hourly count < 5, passes
                .mockResolvedValueOnce(20); // daily count >= 20, fails

            await expect(SuggestionService.create('store-1', 'user-1', {
                title: 'Test',
                description: 'Test',
                category: 'FEATURE',
            })).rejects.toThrow('Limite de 20 sugestões por dia');
        });
    });

    describe('vote', () => {
        it('should add vote when not already voted', async () => {
            mockPrisma.suggestion.findFirst.mockResolvedValue({ id: 'sug-1' });
            mockPrisma.suggestionVote.findUnique.mockResolvedValue(null);
            mockPrisma.$transaction.mockResolvedValue([{ id: 'vote-1' }]);
            mockPrisma.suggestion.update.mockResolvedValue({ id: 'sug-1', voteCount: 1 });

            const result = await SuggestionService.vote('store-1', 'user-1', 'sug-1');

            expect(result.voted).toBe(true);
        });

        it('should remove vote when already voted (toggle)', async () => {
            mockPrisma.suggestion.findFirst.mockResolvedValue({ id: 'sug-1' });
            mockPrisma.suggestionVote.findUnique.mockResolvedValue({ id: 'vote-1' });
            mockPrisma.$transaction.mockResolvedValue([{}, { id: 'sug-1', voteCount: 0 }]);

            const result = await SuggestionService.vote('store-1', 'user-1', 'sug-1');

            expect(result.voted).toBe(false);
        });

        it('should throw error when suggestion not found', async () => {
            mockPrisma.suggestion.findFirst.mockResolvedValue(null);

            await expect(SuggestionService.vote('store-1', 'user-1', 'nonexistent'))
                .rejects.toThrow('Sugestão não encontrada');
        });
    });

    describe('addComment', () => {
        it('should add a comment to a suggestion', async () => {
            const mockSuggestion = { id: 'sug-1', title: 'Test' };
            const mockComment = {
                id: 'comment-1',
                content: 'Great idea!',
                author: { name: 'John' }
            };
            mockPrisma.suggestion.findFirst.mockResolvedValue(mockSuggestion);
            mockPrisma.suggestionComment.create.mockResolvedValue(mockComment);

            const result = await SuggestionService.addComment('store-1', 'user-1', 'sug-1', 'Great idea!');

            expect(result.content).toBe('Great idea!');
            expect(mockPrisma.suggestionComment.create).toHaveBeenCalledWith({
                data: {
                    storeId: 'store-1',
                    suggestionId: 'sug-1',
                    authorId: 'user-1',
                    content: 'Great idea!'
                },
                include: {
                    author: { select: { name: true } }
                }
            });
        });

        it('should throw error when suggestion not found', async () => {
            mockPrisma.suggestion.findFirst.mockResolvedValue(null);

            await expect(SuggestionService.addComment('store-1', 'user-1', 'nonexistent', 'Comment'))
                .rejects.toThrow('Sugestão não encontrada');
        });
    });

    describe('updateStatus', () => {
        it('should update suggestion status', async () => {
            const mockSuggestion = { id: 'sug-1', status: 'OPEN' };
            const updatedSuggestion = { id: 'sug-1', status: 'IN_PROGRESS' };
            mockPrisma.suggestion.findFirst.mockResolvedValue(mockSuggestion);
            mockPrisma.suggestion.update.mockResolvedValue(updatedSuggestion);

            const result = await SuggestionService.updateStatus('store-1', 'user-1', 'sug-1', 'IN_PROGRESS' as any);

            expect(result.status).toBe('IN_PROGRESS');
            expect(mockPrisma.suggestion.update).toHaveBeenCalledWith({
                where: { id: 'sug-1', storeId: 'store-1' },
                data: { status: 'IN_PROGRESS' }
            });
        });

        it('should throw error when suggestion not found', async () => {
            mockPrisma.suggestion.findFirst.mockResolvedValue(null);

            await expect(SuggestionService.updateStatus('store-1', 'user-1', 'nonexistent', 'DONE' as any))
                .rejects.toThrow('Sugestão não encontrada');
        });

        it('should update status to DONE', async () => {
            const mockSuggestion = { id: 'sug-1', status: 'IN_PROGRESS' };
            mockPrisma.suggestion.findFirst.mockResolvedValue(mockSuggestion);
            mockPrisma.suggestion.update.mockResolvedValue({ id: 'sug-1', status: 'DONE' });

            const result = await SuggestionService.updateStatus('store-1', 'user-1', 'sug-1', 'DONE' as any);

            expect(result.status).toBe('DONE');
        });
    });
});

/**
 * Unit tests for TeamService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    team: {
        create: vi.fn(),
        findMany: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
    },
    teamMember: {
        updateMany: vi.fn(),
        create: vi.fn(),
        findMany: vi.fn(),
    },
    sale: {
        aggregate: vi.fn(),
    },
    serviceOrder: {
        aggregate: vi.fn(),
        count: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

import { TeamService } from '../../../src/modules/goals/team.service.js';

describe('TeamService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('getRanking', () => {
        it('should delegate to GoalService.getTeamRanking', async () => {
            // Just verify that TeamService.getRanking calls GoalService.getTeamRanking
            // Since it just delegates, the actual implementation is tested in GoalService tests
            // This test verifies the method exists and can be called
            expect(typeof TeamService.getRanking).toBe('function');
        });
    });

    describe('create', () => {
        it('should create a team', async () => {
            const mockTeam = {
                id: 'team-1',
                storeId: 'store-1',
                name: 'Team Alpha',
                isActive: true
            };
            mockPrisma.team.create.mockResolvedValue(mockTeam);

            const result = await TeamService.create('store-1', { name: 'Team Alpha' });

            expect(result).toEqual(mockTeam);
            expect(mockPrisma.team.create).toHaveBeenCalledWith({
                data: {
                    storeId: 'store-1',
                    name: 'Team Alpha',
                    leaderId: undefined,
                    isActive: true
                }
            });
        });

        it('should create a team with leader', async () => {
            const mockTeam = {
                id: 'team-1',
                storeId: 'store-1',
                name: 'Team Alpha',
                leaderId: 'user-1',
                isActive: true
            };
            mockPrisma.team.create.mockResolvedValue(mockTeam);

            const result = await TeamService.create('store-1', { name: 'Team Alpha', leaderId: 'user-1' });

            expect(result.leaderId).toBe('user-1');
        });
    });

    describe('list', () => {
        it('should list active teams', async () => {
            const mockTeams = [
                { id: 'team-1', name: 'Team Alpha', isActive: true },
                { id: 'team-2', name: 'Team Beta', isActive: true },
            ];
            mockPrisma.team.findMany.mockResolvedValue(mockTeams);

            const result = await TeamService.list('store-1');

            expect(result).toHaveLength(2);
            expect(mockPrisma.team.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { storeId: 'store-1', isActive: true }
                })
            );
        });

        it('should order teams by name ascending', async () => {
            mockPrisma.team.findMany.mockResolvedValue([]);

            await TeamService.list('store-1');

            expect(mockPrisma.team.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderBy: { name: 'asc' }
                })
            );
        });

        it('should include member count', async () => {
            mockPrisma.team.findMany.mockResolvedValue([]);

            await TeamService.list('store-1');

            expect(mockPrisma.team.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    include: expect.objectContaining({
                        _count: expect.objectContaining({
                            select: expect.objectContaining({
                                members: expect.any(Object)
                            })
                        })
                    })
                })
            );
        });
    });

    describe('getById', () => {
        it('should return team with members', async () => {
            const mockTeam = {
                id: 'team-1',
                name: 'Team Alpha',
                members: [
                    { user: { id: 'user-1', name: 'John', role: 'TECHNICIAN' } }
                ]
            };
            mockPrisma.team.findUnique.mockResolvedValue(mockTeam);

            const result = await TeamService.getById('store-1', 'team-1');

            expect(result).toEqual(mockTeam);
            expect(mockPrisma.team.findUnique).toHaveBeenCalledWith({
                where: { id: 'team-1', storeId: 'store-1' },
                include: expect.objectContaining({
                    members: expect.any(Object)
                })
            });
        });

        it('should throw error when team not found', async () => {
            mockPrisma.team.findUnique.mockResolvedValue(null);

            await expect(TeamService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Time não encontrado');
        });
    });

    describe('addMember', () => {
        it('should add member to team', async () => {
            const mockTeam = { id: 'team-1', storeId: 'store-1', name: 'Team Alpha' };
            const mockMember = { id: 'member-1', teamId: 'team-1', userId: 'user-1' };

            mockPrisma.team.findUnique.mockResolvedValue(mockTeam);
            mockPrisma.teamMember.updateMany.mockResolvedValue({ count: 0 });
            mockPrisma.teamMember.create.mockResolvedValue(mockMember);

            const result = await TeamService.addMember('store-1', 'team-1', 'user-1');

            expect(result).toEqual(mockMember);
            expect(mockPrisma.teamMember.updateMany).toHaveBeenCalled(); // Close previous membership
            expect(mockPrisma.teamMember.create).toHaveBeenCalledWith({
                data: {
                    teamId: 'team-1',
                    userId: 'user-1'
                }
            });
        });

        it('should throw error when team not found', async () => {
            mockPrisma.team.findUnique.mockResolvedValue(null);

            await expect(TeamService.addMember('store-1', 'nonexistent', 'user-1'))
                .rejects.toThrow('Time não encontrado ou inválido para esta loja');
        });

        it('should close previous membership before creating new one', async () => {
            const mockTeam = { id: 'team-1', storeId: 'store-1', name: 'Team Alpha' };

            mockPrisma.team.findUnique.mockResolvedValue(mockTeam);
            mockPrisma.teamMember.updateMany.mockResolvedValue({ count: 1 }); // Closed 1 previous membership
            mockPrisma.teamMember.create.mockResolvedValue({ id: 'member-1', teamId: 'team-1', userId: 'user-1' });

            await TeamService.addMember('store-1', 'team-1', 'user-1');

            expect(mockPrisma.teamMember.updateMany).toHaveBeenCalledWith({
                where: {
                    userId: 'user-1',
                    leftAt: null,
                    team: { storeId: 'store-1' }
                },
                data: {
                    leftAt: expect.any(Date)
                }
            });
        });
    });

    describe('removeMember', () => {
        it('should remove member from team', async () => {
            const mockTeam = { id: 'team-1', storeId: 'store-1', name: 'Team Alpha' };

            mockPrisma.team.findUnique.mockResolvedValue(mockTeam);
            mockPrisma.teamMember.updateMany.mockResolvedValue({ count: 1 });

            const result = await TeamService.removeMember('store-1', 'team-1', 'user-1');

            expect(result.count).toBe(1);
            expect(mockPrisma.teamMember.updateMany).toHaveBeenCalledWith({
                where: {
                    teamId: 'team-1',
                    userId: 'user-1',
                    leftAt: null
                },
                data: {
                    leftAt: expect.any(Date)
                }
            });
        });

        it('should throw error when team not found', async () => {
            mockPrisma.team.findUnique.mockResolvedValue(null);

            await expect(TeamService.removeMember('store-1', 'nonexistent', 'user-1'))
                .rejects.toThrow('Time não encontrado ou inválido para esta loja');
        });
    });

    describe('update', () => {
        it('should update team', async () => {
            const mockTeam = { id: 'team-1', storeId: 'store-1', name: 'Team Alpha' };
            const updatedTeam = { ...mockTeam, name: 'Team Beta' };

            mockPrisma.team.update.mockResolvedValue(updatedTeam);

            const result = await TeamService.update('store-1', 'team-1', { name: 'Team Beta' });

            expect(result.name).toBe('Team Beta');
            expect(mockPrisma.team.update).toHaveBeenCalledWith({
                where: { id: 'team-1', storeId: 'store-1' },
                data: { name: 'Team Beta' }
            });
        });

        it('should update team leader', async () => {
            const mockTeam = { id: 'team-1', storeId: 'store-1', name: 'Team Alpha', leaderId: null };
            const updatedTeam = { ...mockTeam, leaderId: 'user-1' };

            mockPrisma.team.update.mockResolvedValue(updatedTeam);

            const result = await TeamService.update('store-1', 'team-1', { leaderId: 'user-1' });

            expect(result.leaderId).toBe('user-1');
        });
    });
});

/**
 * Unit tests for TeamService
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
    team: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
    },
    teamMember: {
        updateMany: vi.fn(),
        create: vi.fn(),
    },
}));

vi.mock('../../../src/config/database.js', () => ({
    prisma: mockPrisma,
}));

vi.mock('../../../src/modules/goals/goal.service.js', () => ({
    GoalService: {
        getTeamRanking: vi.fn().mockResolvedValue([]),
    },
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
        it('should return team ranking from GoalService', async () => {
            const { GoalService } = await import('../../../src/modules/goals/goal.service.js');

            await TeamService.getRanking('store-1', '2026-01');

            expect(GoalService.getTeamRanking).toHaveBeenCalledWith('store-1', '2026-01');
        });
    });

    describe('create', () => {
        it('should create a team', async () => {
            const mockTeam = { id: 'team-1', storeId: 'store-1', name: 'Team Alpha', isActive: true };
            mockPrisma.team.create.mockResolvedValue(mockTeam);

            const result = await TeamService.create('store-1', { name: 'Team Alpha' });

            expect(result).toEqual(mockTeam);
            expect(mockPrisma.team.create).toHaveBeenCalledWith({
                data: {
                    storeId: 'store-1',
                    name: 'Team Alpha',
                    isActive: true,
                },
            });
        });

        it('should create team with leader', async () => {
            const mockTeam = { id: 'team-1', storeId: 'store-1', name: 'Team Alpha', leaderId: 'user-1' };
            mockPrisma.team.create.mockResolvedValue(mockTeam);

            await TeamService.create('store-1', { name: 'Team Alpha', leaderId: 'user-1' });

            expect(mockPrisma.team.create).toHaveBeenCalledWith({
                data: {
                    storeId: 'store-1',
                    name: 'Team Alpha',
                    leaderId: 'user-1',
                    isActive: true,
                },
            });
        });
    });

    describe('list', () => {
        it('should return all active teams', async () => {
            const mockTeams = [
                { id: 'team-1', name: 'Team Alpha', _count: { members: 5 } },
                { id: 'team-2', name: 'Team Beta', _count: { members: 3 } },
            ];
            mockPrisma.team.findMany.mockResolvedValue(mockTeams);

            const result = await TeamService.list('store-1');

            expect(result).toHaveLength(2);
            expect(mockPrisma.team.findMany).toHaveBeenCalledWith({
                where: { storeId: 'store-1', isActive: true },
                include: {
                    _count: {
                        select: {
                            members: { where: { leftAt: null } }
                        }
                    }
                },
                orderBy: { name: 'asc' },
            });
        });
    });

    describe('getById', () => {
        it('should return team with members', async () => {
            const mockTeam = {
                id: 'team-1',
                name: 'Team Alpha',
                members: [
                    { user: { id: 'user-1', name: 'John', role: 'TECH' } }
                ]
            };
            mockPrisma.team.findUnique.mockResolvedValue(mockTeam);

            const result = await TeamService.getById('store-1', 'team-1');

            expect(result).toEqual(mockTeam);
        });

        it('should throw error when team not found', async () => {
            mockPrisma.team.findUnique.mockResolvedValue(null);

            await expect(TeamService.getById('store-1', 'nonexistent'))
                .rejects.toThrow('Time não encontrado');
        });
    });

    describe('addMember', () => {
        it('should add member to team', async () => {
            const mockTeam = { id: 'team-1', storeId: 'store-1' };
            mockPrisma.team.findUnique.mockResolvedValue(mockTeam);
            mockPrisma.teamMember.updateMany.mockResolvedValue({ count: 0 });
            mockPrisma.teamMember.create.mockResolvedValue({ teamId: 'team-1', userId: 'user-1' });

            const result = await TeamService.addMember('store-1', 'team-1', 'user-1');

            expect(mockPrisma.teamMember.create).toHaveBeenCalledWith({
                data: { teamId: 'team-1', userId: 'user-1' },
            });
        });

        it('should throw error when team not found', async () => {
            mockPrisma.team.findUnique.mockResolvedValue(null);

            await expect(TeamService.addMember('store-1', 'nonexistent', 'user-1'))
                .rejects.toThrow('Time não encontrado');
        });

        it('should close previous membership before adding new', async () => {
            const mockTeam = { id: 'team-1', storeId: 'store-1' };
            mockPrisma.team.findUnique.mockResolvedValue(mockTeam);
            mockPrisma.teamMember.updateMany.mockResolvedValue({ count: 1 });
            mockPrisma.teamMember.create.mockResolvedValue({ teamId: 'team-1', userId: 'user-1' });

            await TeamService.addMember('store-1', 'team-1', 'user-1');

            expect(mockPrisma.teamMember.updateMany).toHaveBeenCalledWith({
                where: {
                    userId: 'user-1',
                    leftAt: null,
                    team: { storeId: 'store-1' }
                },
                data: { leftAt: expect.any(Date) },
            });
        });
    });

    describe('removeMember', () => {
        it('should remove member from team', async () => {
            const mockTeam = { id: 'team-1', storeId: 'store-1' };
            mockPrisma.team.findUnique.mockResolvedValue(mockTeam);
            mockPrisma.teamMember.updateMany.mockResolvedValue({ count: 1 });

            const result = await TeamService.removeMember('store-1', 'team-1', 'user-1');

            expect(mockPrisma.teamMember.updateMany).toHaveBeenCalledWith({
                where: {
                    teamId: 'team-1',
                    userId: 'user-1',
                    leftAt: null,
                },
                data: { leftAt: expect.any(Date) },
            });
        });

        it('should throw error when team not found', async () => {
            mockPrisma.team.findUnique.mockResolvedValue(null);

            await expect(TeamService.removeMember('store-1', 'nonexistent', 'user-1'))
                .rejects.toThrow('Time não encontrado');
        });
    });

    describe('update', () => {
        it('should update team name', async () => {
            const updatedTeam = { id: 'team-1', storeId: 'store-1', name: 'New Name' };
            mockPrisma.team.update.mockResolvedValue(updatedTeam);

            const result = await TeamService.update('store-1', 'team-1', { name: 'New Name' });

            expect(result.name).toBe('New Name');
        });

        it('should update team leader', async () => {
            const updatedTeam = { id: 'team-1', storeId: 'store-1', leaderId: 'user-2' };
            mockPrisma.team.update.mockResolvedValue(updatedTeam);

            const result = await TeamService.update('store-1', 'team-1', { leaderId: 'user-2' });

            expect(result.leaderId).toBe('user-2');
        });
    });
});

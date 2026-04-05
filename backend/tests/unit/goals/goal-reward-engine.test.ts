/**
 * Unit tests for GoalRewardEngine
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockTx = vi.hoisted(() => ({
    goal: { findMany: vi.fn(), update: vi.fn() },
    commission: { create: vi.fn(), findFirst: vi.fn() },
    teamMember: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
    goalReward: { findFirst: vi.fn(), create: vi.fn() },
}));

vi.mock('../../../src/config/database.js', () => ({ prisma: mockTx }));

import { GoalRewardEngine } from '../../../src/modules/goals/goal-reward.engine.js';

describe('GoalRewardEngine', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.restoreAllMocks());

    describe('evaluateAndPayGoals', () => {
        it('should return early when no goals achieved 100%', async () => {
            const snapshotPayload = { goalsSummary: [{ id: 'goal-1', achieved: 80, target: 100 }] };
            await GoalRewardEngine.evaluateAndPayGoals(mockTx as any, 'store-1', 3, 2026, snapshotPayload);
            expect(mockTx.commission.create).not.toHaveBeenCalled();
        });

        it('should process goals that achieved 100% or more', async () => {
            const snapshotPayload = { goalsSummary: [{ id: 'goal-1', achieved: 110, target: 100 }] };
            const dbGoals = [{ id: 'goal-1', userId: 'user-1', rewardAmount: 5000, rewardTiers: null }];
            mockTx.goal.findMany.mockResolvedValue(dbGoals);
            mockTx.goalReward.findFirst.mockResolvedValue(null);
            mockTx.commission.findFirst.mockResolvedValue(null);
            mockTx.commission.create.mockResolvedValue({});
            mockTx.goal.update.mockResolvedValue({});
            await GoalRewardEngine.evaluateAndPayGoals(mockTx as any, 'store-1', 3, 2026, snapshotPayload);
            expect(mockTx.goal.findMany).toHaveBeenCalled();
        });

        it('should handle reward tiers correctly', async () => {
            const snapshotPayload = { goalsSummary: [{ id: 'goal-1', achieved: 150, target: 100 }] };
            const dbGoals = [{
                id: 'goal-1', userId: 'user-1', rewardAmount: 1000,
                rewardTiers: [
                    { threshold: 100, rewardAmount: 5000 },
                    { threshold: 150, rewardAmount: 10000 }
                ]
            }];
            mockTx.goal.findMany.mockResolvedValue(dbGoals);
            mockTx.goalReward.findFirst.mockResolvedValue(null);
            mockTx.commission.findFirst.mockResolvedValue(null);
            mockTx.commission.create.mockResolvedValue({});
            mockTx.goal.update.mockResolvedValue({});
            await GoalRewardEngine.evaluateAndPayGoals(mockTx as any, 'store-1', 3, 2026, snapshotPayload);
            expect(mockTx.commission.create).toHaveBeenCalled();
        });

        it('should skip goals with no reward amount', async () => {
            const snapshotPayload = { goalsSummary: [{ id: 'goal-1', achieved: 110, target: 100 }] };
            const dbGoals = [{ id: 'goal-1', userId: 'user-1', rewardAmount: 0, rewardTiers: null }];
            mockTx.goal.findMany.mockResolvedValue(dbGoals);
            await GoalRewardEngine.evaluateAndPayGoals(mockTx as any, 'store-1', 3, 2026, snapshotPayload);
            expect(mockTx.commission.create).not.toHaveBeenCalled();
        });

        it('should handle team goals', async () => {
            const snapshotPayload = { goalsSummary: [{ id: 'team-goal-1', achieved: 120, target: 100, teamId: 'team-1' }] };
            const dbGoals = [{ id: 'team-goal-1', teamId: 'team-1', rewardAmount: 8000, rewardTiers: null }];
            mockTx.goal.findMany.mockResolvedValue(dbGoals);
            mockTx.goalReward.findFirst.mockResolvedValue(null);
            mockTx.teamMember.findMany.mockResolvedValue([{ userId: 'user-1' }, { userId: 'user-2' }]);
            mockTx.user.findMany.mockResolvedValue([{ id: 'user-1' }, { id: 'user-2' }]);
            mockTx.commission.findFirst.mockResolvedValue(null);
            mockTx.commission.create.mockResolvedValue({});
            mockTx.goal.update.mockResolvedValue({});
            await GoalRewardEngine.evaluateAndPayGoals(mockTx as any, 'store-1', 3, 2026, snapshotPayload);
            expect(mockTx.teamMember.findMany).toHaveBeenCalled();
        });

        it('should skip creating commission if already exists (idempotency)', async () => {
            const snapshotPayload = { goalsSummary: [{ id: 'goal-1', achieved: 110, target: 100 }] };
            const dbGoals = [{ id: 'goal-1', userId: 'user-1', rewardAmount: 5000, rewardTiers: null }];
            mockTx.goal.findMany.mockResolvedValue(dbGoals);
            mockTx.goalReward.findFirst.mockResolvedValue(null);
            mockTx.commission.findFirst.mockResolvedValue({ id: 'existing' }); // Already exists!
            await GoalRewardEngine.evaluateAndPayGoals(mockTx as any, 'store-1', 3, 2026, snapshotPayload);
            expect(mockTx.commission.create).not.toHaveBeenCalled();
        });
    });
});

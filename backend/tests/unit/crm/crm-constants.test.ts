/**
 * Unit tests for CRM Constants
 */
import { describe, it, expect } from 'vitest';
import { LOSS_REASONS, isValidLossReason } from '../../../src/modules/crm/crm.constants.js';

describe('CRM Constants', () => {
    describe('LOSS_REASONS', () => {
        it('should contain expected loss reasons', () => {
            expect(LOSS_REASONS).toContain('OTHER');
            expect(LOSS_REASONS).toContain('PRICE_TOO_HIGH');
            expect(LOSS_REASONS).toContain('COMPETITOR_BETTER');
            expect(LOSS_REASONS).toContain('NO_BUDGET');
            expect(LOSS_REASONS).toContain('TIMING_NOT_RIGHT');
        });

        it('should have all reasons as string literals', () => {
            LOSS_REASONS.forEach(reason => {
                expect(typeof reason).toBe('string');
            });
        });

        it('should have at least 5 reasons', () => {
            expect(LOSS_REASONS.length).toBeGreaterThanOrEqual(5);
        });
    });

    describe('isValidLossReason', () => {
        it('should return true for valid reasons', () => {
            expect(isValidLossReason('OTHER')).toBe(true);
            expect(isValidLossReason('PRICE_TOO_HIGH')).toBe(true);
            expect(isValidLossReason('COMPETITOR_BETTER')).toBe(true);
        });

        it('should return false for invalid reasons', () => {
            expect(isValidLossReason('INVALID_REASON')).toBe(false);
            expect(isValidLossReason('')).toBe(false);
            expect(isValidLossReason('other')).toBe(false); // case sensitive
        });

        it('should narrow type when valid', () => {
            const reason = 'OTHER';
            if (isValidLossReason(reason)) {
                expect(reason).toBe('OTHER');
            }
        });
    });
});

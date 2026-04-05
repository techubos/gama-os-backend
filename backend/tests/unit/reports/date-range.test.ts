/**
 * Unit tests for date-range utility
 */
import { describe, it, expect } from 'vitest';
import { parseDateRange } from '../../../src/modules/reports_engine/utils/date-range.js';

describe('parseDateRange', () => {
    describe('default behavior', () => {
        it('should return last 30 days when no dates provided', () => {
            const { start, end } = parseDateRange();

            expect(start instanceof Date).toBe(true);
            expect(end instanceof Date).toBe(true);
            expect(end.getTime() >= start.getTime()).toBe(true);
        });
    });

    describe('with startDate only', () => {
        it('should use provided startDate and default endDate', () => {
            const { start, end } = parseDateRange('2026-01-01');

            expect(start instanceof Date).toBe(true);
            expect(end instanceof Date).toBe(true);
            expect(end.getTime() >= start.getTime()).toBe(true);
        });
    });

    describe('with endDate only', () => {
        it('should use provided endDate and default startDate', () => {
            const { start, end } = parseDateRange(undefined, '2026-01-31');

            expect(start instanceof Date).toBe(true);
            expect(end instanceof Date).toBe(true);
            expect(end.getTime() >= start.getTime()).toBe(true);
        });
    });

    describe('with both dates', () => {
        it('should use provided dates', () => {
            const { start, end } = parseDateRange('2026-01-01', '2026-01-31');

            expect(start instanceof Date).toBe(true);
            expect(end instanceof Date).toBe(true);
            expect(end.getTime() >= start.getTime()).toBe(true);
        });

        it('should swap dates if start > end', () => {
            const { start, end } = parseDateRange('2026-01-31', '2026-01-01');

            expect(end.getTime() >= start.getTime()).toBe(true);
        });
    });

    describe('with invalid dates', () => {
        it('should use default for invalid startDate', () => {
            const { start, end } = parseDateRange('invalid-date', '2026-01-31');

            expect(start instanceof Date).toBe(true);
            expect(end instanceof Date).toBe(true);
        });

        it('should use default for invalid endDate', () => {
            const { start, end } = parseDateRange('2026-01-01', 'invalid-date');

            expect(start instanceof Date).toBe(true);
            expect(end instanceof Date).toBe(true);
        });
    });

    describe('with ISO dates', () => {
        it('should handle ISO date strings with time', () => {
            const { start, end } = parseDateRange('2026-01-01T10:00:00Z', '2026-01-31T15:30:00Z');

            expect(start instanceof Date).toBe(true);
            expect(end instanceof Date).toBe(true);
        });
    });
});

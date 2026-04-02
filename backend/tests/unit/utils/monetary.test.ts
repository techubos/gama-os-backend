import { describe, it, expect } from 'vitest';
import { MonetaryUtil } from '../../../src/utils/monetary.js';

describe('MonetaryUtil', () => {
  describe('toCents / toDisplay', () => {
    it('should convert reais to cents correctly', () => {
      expect(MonetaryUtil.toCents(10.50)).toBe(1050);
      expect(MonetaryUtil.toCents(100)).toBe(10000);
      expect(MonetaryUtil.toCents(0.01)).toBe(1);
      expect(MonetaryUtil.toCents(0)).toBe(0);
    });

    it('should convert cents to reais correctly', () => {
      expect(MonetaryUtil.toDisplay(1050)).toBe(10.50);
      expect(MonetaryUtil.toDisplay(10000)).toBe(100);
      expect(MonetaryUtil.toDisplay(1)).toBe(0.01);
      expect(MonetaryUtil.toDisplay(0)).toBe(0);
    });

    it('should round correctly on toCents', () => {
      expect(MonetaryUtil.toCents(10.555)).toBe(1056); // rounds up
      expect(MonetaryUtil.toCents(10.554)).toBe(1055); // rounds down
      expect(MonetaryUtil.toCents(10.5)).toBe(1050); // exact
    });
  });

  describe('roundCents', () => {
    it('should round to nearest integer', () => {
      expect(MonetaryUtil.roundCents(10.4)).toBe(10);
      expect(MonetaryUtil.roundCents(10.5)).toBe(11);
      expect(MonetaryUtil.roundCents(10.9)).toBe(11);
    });
  });

  describe('floorCents', () => {
    it('should floor to lower integer', () => {
      expect(MonetaryUtil.floorCents(10.9)).toBe(10);
      expect(MonetaryUtil.floorCents(10.1)).toBe(10);
    });
  });

  describe('ceilCents', () => {
    it('should ceil to higher integer', () => {
      expect(MonetaryUtil.ceilCents(10.1)).toBe(11);
      expect(MonetaryUtil.ceilCents(10.9)).toBe(11);
    });
  });

  describe('calculatePercentage', () => {
    it('should calculate percentage correctly with round', () => {
      // 10% of 1000 cents = 100 cents
      expect(MonetaryUtil.calculatePercentage(1000, 10, 'round')).toBe(100);
      // 15% of 1000 cents = 150 cents
      expect(MonetaryUtil.calculatePercentage(1000, 15, 'round')).toBe(150);
    });

    it('should calculate percentage correctly with floor', () => {
      expect(MonetaryUtil.calculatePercentage(1000, 10, 'floor')).toBe(100);
      // 33.33% of 100 should floor to 33
      expect(MonetaryUtil.calculatePercentage(100, 33.33, 'floor')).toBe(33);
    });

    it('should calculate percentage correctly with ceil', () => {
      expect(MonetaryUtil.calculatePercentage(100, 10, 'ceil')).toBe(10);
      // 33.33% of 100 should ceil to 34
      expect(MonetaryUtil.calculatePercentage(100, 33.33, 'ceil')).toBe(34);
    });
  });

  describe('calculateMargin', () => {
    it('should calculate margin percentage correctly', () => {
      // profit 250, revenue 1000 = 25% margin
      expect(MonetaryUtil.calculateMargin(250, 1000)).toBe(2500); // returns * 100

      // profit 500, revenue 1000 = 50% margin
      expect(MonetaryUtil.calculateMargin(500, 1000)).toBe(5000);

      // profit 0, revenue 1000 = 0% margin
      expect(MonetaryUtil.calculateMargin(0, 1000)).toBe(0);
    });

    it('should return 0 when grossRevenue is 0', () => {
      expect(MonetaryUtil.calculateMargin(100, 0)).toBe(0);
    });

    it('should handle negative profit (loss)', () => {
      // loss of 100 on revenue 1000 = -10% margin
      expect(MonetaryUtil.calculateMargin(-100, 1000)).toBe(-1000);
    });
  });

  describe('calculateSuggestedReserve', () => {
    it('should calculate 10% reserve correctly', () => {
      expect(MonetaryUtil.calculateSuggestedReserve(1000)).toBe(100);
      expect(MonetaryUtil.calculateSuggestedReserve(10000)).toBe(1000);
      expect(MonetaryUtil.calculateSuggestedReserve(0)).toBe(0);
    });

    it('should return 0 for zero or negative profit', () => {
      expect(MonetaryUtil.calculateSuggestedReserve(0)).toBe(0);
      expect(MonetaryUtil.calculateSuggestedReserve(-100)).toBe(0);
    });

    it('should round reserve correctly', () => {
      // 10% of 999 = 99.9 -> rounds to 100
      expect(MonetaryUtil.calculateSuggestedReserve(999)).toBe(100);
    });
  });
});

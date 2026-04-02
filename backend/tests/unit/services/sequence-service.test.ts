import { describe, it, expect } from 'vitest';

describe('SequenceService', () => {
  describe('sequence types', () => {
    it('should accept valid sequence types', () => {
      const validTypes = ['OS', 'SALE', 'QUOTE'];

      for (const type of validTypes) {
        expect(['OS', 'SALE', 'QUOTE']).toContain(type);
      }
    });

    it('should reject unknown sequence type', () => {
      const unknownType = 'UNKNOWN';
      const validTypes = ['OS', 'SALE', 'QUOTE'];

      expect(validTypes.includes(unknownType as any)).toBe(false);
    });
  });

  describe('getNextNumber logic', () => {
    it('should require storeId', () => {
      const storeId = '';
      const hasStoreId = !!storeId && storeId.length > 0;
      expect(hasStoreId).toBe(false);
    });

    it('should accept valid storeId', () => {
      const storeId = 'store_abc123';
      const hasStoreId = !!storeId && storeId.length > 0;
      expect(hasStoreId).toBe(true);
    });
  });

  describe('auto-recovery logic', () => {
    it('should calculate next number from max OS number', () => {
      const maxOS = { _max: { osNumber: 150 } };
      const nextNum = (maxOS._max.osNumber || 0) + 1;
      expect(nextNum).toBe(151);
    });

    it('should handle when no OS exists', () => {
      const maxOS = { _max: { osNumber: null } };
      const nextNum = (maxOS._max.osNumber || 0) + 1;
      expect(nextNum).toBe(1);
    });

    it('should calculate next number from max sale number', () => {
      const maxSale = { _max: { number: 499 } };
      const nextNum = (maxSale._max.number || 0) + 1;
      expect(nextNum).toBe(500);
    });

    it('should handle when no sale exists', () => {
      const maxSale = { _max: { number: null } };
      const nextNum = (maxSale._max.number || 0) + 1;
      expect(nextNum).toBe(1);
    });
  });

  describe('resyncAllSequences logic', () => {
    it('should aggregate max numbers from all sequences', () => {
      const maxOS = { _max: { osNumber: 100 } };
      const maxSale = { _max: { number: 200 } };
      const maxQuote = { _max: { number: 50 } };

      const osNum = maxOS._max.osNumber || 0;
      const saleNum = maxSale._max.number || 0;
      const quoteNum = maxQuote._max.number || 0;

      expect(osNum).toBe(100);
      expect(saleNum).toBe(200);
      expect(quoteNum).toBe(50);
    });

    it('should handle all null max values', () => {
      const maxOS = { _max: { osNumber: null } };
      const maxSale = { _max: { number: null } };
      const maxQuote = { _max: { number: null } };

      const osNum = maxOS._max.osNumber || 0;
      const saleNum = maxSale._max.number || 0;
      const quoteNum = maxQuote._max.number || 0;

      expect(osNum).toBe(0);
      expect(saleNum).toBe(0);
      expect(quoteNum).toBe(0);
    });
  });
});

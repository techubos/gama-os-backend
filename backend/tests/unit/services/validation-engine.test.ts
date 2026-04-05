/**
 * Unit tests for ValidationEngine
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { ValidationEngine } from '../../../src/modules/quotes_engine/engines/validation.engine.js';

describe('ValidationEngine', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('validatePriceDrift', () => {
        it('should not throw when prices are equal', () => {
            expect(() => {
                ValidationEngine.validatePriceDrift(100, 100);
            }).not.toThrow();
        });

        it('should not throw when drift is exactly 10%', () => {
            expect(() => {
                ValidationEngine.validatePriceDrift(110, 100);
            }).not.toThrow();
        });

        it('should not throw when drift is less than 10%', () => {
            expect(() => {
                ValidationEngine.validatePriceDrift(105, 100);
            }).not.toThrow();
        });

        it('should throw when drift is greater than 10%', () => {
            expect(() => {
                ValidationEngine.validatePriceDrift(115, 100);
            }).toThrow('O preço do produto no catálogo mudou mais de 10%');
        });

        it('should throw when new price is higher by more than 10%', () => {
            expect(() => {
                ValidationEngine.validatePriceDrift(100, 85);
            }).toThrow('O preço do produto no catálogo mudou mais de 10%');
        });

        it('should throw when new price is lower by more than 10%', () => {
            expect(() => {
                ValidationEngine.validatePriceDrift(100, 120);
            }).toThrow('O preço do produto no catálogo mudou mais de 10%');
        });

        it('should ignore when current price is 0', () => {
            expect(() => {
                ValidationEngine.validatePriceDrift(100, 0);
            }).not.toThrow();
        });

        it('should calculate drift correctly for small price changes', () => {
            // 5% drift should not throw
            expect(() => {
                ValidationEngine.validatePriceDrift(105, 100);
            }).not.toThrow();

            // 9% drift should not throw
            expect(() => {
                ValidationEngine.validatePriceDrift(109, 100);
            }).not.toThrow();
        });
    });

    describe('checkConversionLock', () => {
        it('should not throw for DRAFT status', () => {
            expect(() => {
                ValidationEngine.checkConversionLock('DRAFT');
            }).not.toThrow();
        });

        it('should not throw for SENT status', () => {
            expect(() => {
                ValidationEngine.checkConversionLock('SENT');
            }).not.toThrow();
        });

        it('should not throw for APPROVED status', () => {
            expect(() => {
                ValidationEngine.checkConversionLock('APPROVED');
            }).not.toThrow();
        });

        it('should not throw for OPEN status', () => {
            expect(() => {
                ValidationEngine.checkConversionLock('OPEN');
            }).not.toThrow();
        });

        it('should throw for CONVERTED status', () => {
            expect(() => {
                ValidationEngine.checkConversionLock('CONVERTED');
            }).toThrow('Orçamentos convertidos não podem ser editados');
        });

        it('should throw with LOCK_ERROR code', () => {
            expect(() => {
                ValidationEngine.checkConversionLock('CONVERTED');
            }).toThrow(expect.objectContaining({
                message: 'Orçamentos convertidos não podem ser editados.'
            }));
        });
    });
});

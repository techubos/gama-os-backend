import { AppError } from '../../../utils/errors.js';

export class ValidationEngine {
    /**
     * Verifica se o preço do orçamento ainda é válido comparado ao preço atual do catálogo
     * Se a divergência for > 10%, lança PRICE_OUTDATED
     */
    static validatePriceDrift(quotePrice: number, currentPrice: number) {
        if (currentPrice === 0) return; // Se o produto sumiu ou está sem preço, ignora ou trata diferente

        const drift = Math.abs(quotePrice - currentPrice) / currentPrice;

        if (drift > 0.10) {
            throw new AppError('O preço do produto no catálogo mudou mais de 10% desde a criação do orçamento.', 400, 'PRICE_OUTDATED');
        }
    }

    /**
     * Bloqueia edição se o orçamento já estiver convertido
     */
    static checkConversionLock(status: string) {
        if (status === 'CONVERTED') {
            throw new AppError('Orçamentos convertidos não podem ser editados.', 400, 'LOCK_ERROR');
        }
    }
}

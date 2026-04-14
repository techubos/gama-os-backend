import { startOfDay, endOfDay, parseISO, isValid } from 'date-fns';

/**
 * Utilitário robusto para parsing de intervalos de datas.
 * Evita concatenação de strings e garante validade do Range.
 */
export function parseDateRange(startValue?: string, endValue?: string) {
    // Default: Últimos 30 dias
    const now = new Date();
    let start = new Date(new Date().setDate(now.getDate() - 30));
    let end = now;

    if (startValue) {
        const parsedStart = parseISO(startValue);
        if (isValid(parsedStart)) {
            start = parsedStart;
        }
    }

    if (endValue) {
        const parsedEnd = parseISO(endValue);
        if (isValid(parsedEnd)) {
            end = parsedEnd;
        }
    }

    // Garantir que o range seja consistente (start <= end)
    if (start > end) {
        [start, end] = [end, start];
    }

    return {
        start: startOfDay(start),
        end: endOfDay(end)
    };
}

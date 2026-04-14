import { parseISO, isValid } from 'date-fns';

/**
 * Utilitário robusto para parsing de intervalos de datas.
 * Evita concatenação de strings e garante validade do Range.
 * 100% UTC — sem drift de timezone.
 */
export function parseDateRange(startValue?: string, endValue?: string) {
    // Default: Últimos 30 dias em UTC
    const now = new Date();
    let start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 30, 0, 0, 0, 0));
    let end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));

    if (startValue) {
        const parsedStart = parseISO(startValue);
        if (isValid(parsedStart)) {
            // parseISO pode retornar UTC ou local — normaliza para UTC midnight
            start = new Date(Date.UTC(
                parsedStart.getUTCFullYear(),
                parsedStart.getUTCMonth(),
                parsedStart.getUTCDate(),
                0, 0, 0, 0
            ));
        }
    }

    if (endValue) {
        const parsedEnd = parseISO(endValue);
        if (isValid(parsedEnd)) {
            end = new Date(Date.UTC(
                parsedEnd.getUTCFullYear(),
                parsedEnd.getUTCMonth(),
                parsedEnd.getUTCDate(),
                23, 59, 59, 999
            ));
        }
    }

    // Garantir que o range seja consistente (start <= end)
    if (start > end) {
        [start, end] = [end, start];
    }

    return { start, end };
}

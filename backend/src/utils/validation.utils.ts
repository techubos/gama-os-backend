/**
 * Validation utilities for GAMA OS
 * Centralizes input validation to prevent injection and malformed data
 */

/**
 * Validates that an ID is in correct format (UUID or CUID)
 * @param id - The ID to validate
 * @returns true if valid, false otherwise
 */
export function isValidId(id: string): boolean {
    if (!id || typeof id !== 'string') return false;

    // UUID format (ex: a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11)
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(id)) return true;

    // CUID format (ex: cmn0b5hvi00001ysil7pokr52) - used by Prisma default
    const cuidRegex = /^c[a-z0-9]{24}$/i;
    if (cuidRegex.test(id)) return true;

    return false;
}

/**
 * Sanitizes a string to prevent injection attacks
 * Removes potentially dangerous characters
 */
export function sanitizeString(input: string): string {
    if (!input || typeof input !== 'string') return '';

    // Remove null bytes and control characters
    return input.replace(/[\x00-\x1F\x7F]/g, '')
        .trim();
}

/**
 * Validates that a date string is valid
 */
export function isValidDate(date: string | Date): boolean {
    if (!date) return false;
    const d = new Date(date);
    return !isNaN(d.getTime());
}

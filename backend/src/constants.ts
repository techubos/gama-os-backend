/**
 * Shared constants for the GAMA OS backend.
 * Magic numbers are extracted here for better maintainability.
 */

// ============================
// TIME & DURATION CONSTANTS
// ============================

/** 1 minute in milliseconds (rate limit window) */
export const ONE_MINUTE_MS = 60 * 1000;

/** 15 minutes in milliseconds (login rate limit window) */
export const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

/** 1 second in milliseconds */
export const ONE_SECOND_MS = 1000;

/** 1 hour in seconds (Cache-Control max-age) */
export const ONE_HOUR_SECONDS = 60 * 60;

/** 1 year in seconds (HSTS max-age) */
export const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

// Redis
/** Redis connection timeout in milliseconds */
export const REDIS_CONNECT_TIMEOUT_MS = 10 * 1000;

/** Redis max retry delay in milliseconds */
export const REDIS_MAX_RETRY_DELAY_MS = 3 * 1000;

/** Redis retry delay multiplier */
export const REDIS_RETRY_DELAY_MULTIPLIER = 100;

// ============================
// DATABASE & QUERY CONSTANTS
// ============================

/** Default take limit for Prisma findMany queries */
export const DEFAULT_TAKE_LIMIT = 50;

/** Slow query threshold in milliseconds (database.ts) */
export const SLOW_QUERY_THRESHOLD_DB_MS = 100;

/** Slow query threshold in milliseconds (query guards) */
export const SLOW_QUERY_THRESHOLD_GUARD_MS = 200;

/** Slow endpoint threshold in milliseconds (system doctor) */
export const SLOW_ENDPOINT_THRESHOLD_MS = 300;

// ============================
// HEALTH CHECK CONSTANTS
// ============================

/** Initial health score (system doctor) */
export const INITIAL_HEALTH_SCORE = 100;

/** Health score threshold for excellent status */
export const HEALTH_SCORE_EXCELLENT = 90;

/** Health score threshold for warning status */
export const HEALTH_SCORE_WARNING = 70;

// ============================
// LOGGER CONSTANTS
// ============================

/** Max log file size: 10MB */
export const LOG_MAX_FILE_SIZE = 10 * 1024 * 1024;

// ============================
// WORKER CONSTANTS
// ============================

/** Number of failed jobs to clean at once (worker recovery) */
export const WORKER_CLEAN_BATCH_SIZE = 100;

// ============================
// SYSTEM DOCTOR CONSTANTS
// ============================

/** Lookahead lines for useEffect dependency scan */
export const USEFFECT_SCAN_LOOKAHEAD = 40;

/** Lookahead lines for promise catch scan */
export const PROMISE_CATCH_SCAN_LOOKAHEAD = 20;

// ============================
// MONITORING CONSTANTS
// ============================

/** Slow request threshold in milliseconds (monitor service) */
export const SLOW_REQUEST_THRESHOLD_MS = 500;

/** Max number of recent errors to keep in memory */
export const MAX_RECENT_ERRORS = 50;

/** Max number of recent slow queries to keep in memory */
export const MAX_RECENT_SLOW_QUERIES = 50;

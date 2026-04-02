import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";
import { env } from "./env.js";
import { logger } from "./logger.js";

export const initSentry = () => {
    if (!env.SENTRY_DSN) {
        logger.warn("⚠️ SENTRY_DSN not found. Skipping Sentry initialization.");
        return;
    }

    Sentry.init({
        dsn: env.SENTRY_DSN,
        integrations: [
            nodeProfilingIntegration(),
        ],
        // Performance Monitoring
        tracesSampleRate: 1.0,
        profilesSampleRate: 1.0,
    });

    logger.info("🛡️ Sentry v10 initialized for backend");
};

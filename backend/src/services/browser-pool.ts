import type { Browser } from 'puppeteer';
import { logger } from '../config/logger.js';
import { redis } from '../config/redis.js';

interface BrowserInstance {
    browser: Browser;
    lastUsed: number;
    pages: number;
}

const MAX_PAGES_PER_BROWSER = 10;
const BROWSER_IDLE_TIMEOUT_MS = 60000; // 1 minute
const BROWSER_POOL_KEY = 'browser-pool:';

// NOTE: This browser pool is single-instance by design. For distributed deployments,
// browser state should be managed by an external service (e.g., Browserless, puppeteer-cluster).
// Redis is used here only for lightweight metadata, not actual browser instances.

class BrowserPool {
    private browsers: Map<string, BrowserInstance> = new Map();

    async getBrowser(): Promise<Browser> {
        const poolKey = 'main';

        // Check if we have an existing browser in the pool
        let instance = this.browsers.get(poolKey);

        if (instance) {
            const now = Date.now();
            // If browser is old or has too many pages, close it
            if (now - instance.lastUsed > BROWSER_IDLE_TIMEOUT_MS || instance.pages >= MAX_PAGES_PER_BROWSER) {
                logger.info('[BrowserPool] Closing old browser, pages:', instance.pages);
                // Swallow close errors - browser may already be dead or closing, pool will recover on next launch
                await instance.browser.close().catch(() => {});
                this.browsers.delete(poolKey);
                instance = undefined;
            }
        }

        if (!instance) {
            logger.info('[BrowserPool] Launching new browser');
            const puppeteer = await import('puppeteer');
            const browser = await puppeteer.default.launch({
                headless: true,
                args: [
                    '--no-sandbox',
                    '--disable-setuid-sandbox',
                    '--disable-dev-shm-usage',
                    '--disable-gpu',
                    '--single-process'
                ]
            });

            instance = {
                browser,
                lastUsed: Date.now(),
                pages: 0
            };
            this.browsers.set(poolKey, instance);
        }

        instance.lastUsed = Date.now();
        instance.pages++;

        return instance.browser;
    }

    async releasePage(browser: Browser): Promise<void> {
        const instance = this.browsers.get('main');
        if (instance) {
            instance.pages = Math.max(0, instance.pages - 1);
        }
    }

    async closeAll(): Promise<void> {
        logger.info('[BrowserPool] Closing all browsers');
        for (const [, instance] of this.browsers) {
            // Swallow close errors during shutdown - browsers may already be dead
            await instance.browser.close().catch(() => {});
        }
        this.browsers.clear();
    }
}

export const browserPool = new BrowserPool();

// Graceful shutdown
process.on('exit', () => {
    browserPool.closeAll();
});

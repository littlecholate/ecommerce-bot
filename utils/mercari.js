import puppeteer from 'puppeteer';
import fs from 'fs/promises';
import path from 'node:path';

/**
 * MercariJP single-page crawler.
 * - Reuses one browser and one page for all searches (good when you do 1 search at a time).
 * - Prevents concurrent searches on the same page.
 */
export class MercariCrawler {
    browser = null;
    page = null;
    busy = false; // prevents concurrent searches on single page
    logger = (...args) => console.log('[mercari]', ...args);

    constructor(options = {}) {
        const defaults = { detectSold: false };
        this.options = { ...defaults, ...options };
    }

    async initialize() {
        if (this.browser && this.page) return;
        this.browser = await puppeteer.launch({
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox'],
        });

        this.page = await this.browser.newPage();
        await this.page.setViewport({ width: 1366, height: 4000 });
        await this.page.setExtraHTTPHeaders({
            'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36',
            'Accept-Language': 'ja-JP,ja;q=0.9,en-US;q=0.8,en;q=0.7',
        });

        this.logger('Mercari browser & page initialized');
    }

    async close() {
        try {
            if (this.browser) {
                await this.browser.close();
                this.browser = null;
                this.page = null;
                this.busy = false;
                this.logger('Mercari browser closed');
            }
        } catch (err) {
            this.logger('Mercari browser close error:', err);
        }
    }

    async search(keyword, excluded, override = {}) {
        const options = { ...this.options, ...override };

        if (!this.browser || !this.page) {
            throw new Error('Mercari browser is not initialized. Call initialize() first.');
        }

        if (this.busy) {
            throw new Error('Search already in progress. This single-page crawler does not support concurrency.');
        }
        this.busy = true;

        let searchUrl = `https://jp.mercari.com/search?keyword=${encodeURIComponent(keyword)}&sort=created_time&order=desc`;
        searchUrl += options.detectSold === true ? '&status=sold_out' : '&status=on_sale';
        searchUrl += `&exclude_keyword=${excluded}`;

        try {
            this.logger(`Navigating to ${searchUrl}`);
            // reuse the single page; navigate to new URL
            await this.page.goto(searchUrl, { waitUntil: 'networkidle2' });
            await this.page.waitForSelector('li[data-testid="item-cell"]', { timeout: 60000 });

            // extract items
            const results = await this.page.evaluate(() => {
                const results = [];
                const itemElements = document.querySelectorAll('li[data-testid="item-cell"]');

                itemElements.forEach((item) => {
                    const linkElement = item.querySelector('a[data-testid="thumbnail-link"]');
                    const itemElement = item.querySelector('div[itemtype="ITEM_TYPE_MERCARI"]');
                    const priceElement = item.querySelector('.merPrice span.number__6b270ca7');
                    // const currencyElement = item.querySelector('.merPrice span.currency__6b270ca7');

                    if (linkElement && itemElement && priceElement) {
                        results.push({
                            url: linkElement.href,
                            title: itemElement.getAttribute('aria-label'),
                            price: priceElement.innerText.replace(/[^\d.]/g, ''),
                        });
                    }
                });
                return results;
            });

            this.logger(`Found ${results.length} candidate items for "${keyword}".`);
            return results;
        } catch (err) {
            throw err;
        } finally {
            this.busy = false;
        }
    }
}

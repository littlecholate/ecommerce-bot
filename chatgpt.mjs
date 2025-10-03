import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer';

/**
 * Usage:
 *   node search-mercari.mjs "miku"
 *   node search-mercari.mjs "miku" --site=us
 *   node search-mercari.mjs "miku" --site=jp --scrolls=4
 */

const args = process.argv.slice(2);
if (!args.length) {
    console.error('Usage: node search-mercari.mjs <keyword> [--site=us|jp] [--scrolls=N]');
    process.exit(1);
}

const keyword = args[0];
const siteArg = args.find((a) => a.startsWith('--site=')) || '--site=us';
const site = siteArg.split('=')[1]; // 'us' | 'jp'
const scrollsArg = args.find((a) => a.startsWith('--scrolls='));
const scrolls = Number(scrollsArg?.split('=')[1] ?? 2);

const SITE =
    site === 'jp'
        ? { base: 'https://jp.mercari.com', search: (k) => `https://jp.mercari.com/search?keyword=${encodeURIComponent(k)}` }
        : { base: 'https://www.mercari.com', search: (k) => `https://www.mercari.com/search/?keyword=${encodeURIComponent(k)}` };

(async () => {
    const browser = await puppeteer.launch({
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });

    const page = await browser.newPage();

    // Be a bit polite and reduce bot-y signals
    await page.setViewport({ width: 1366, height: 900 });
    await page.setUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' + '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );

    const url = SITE.search(keyword);
    console.log(`Navigating to: ${url}`);
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60_000 });

    // Wait for any item links to show up
    await page.waitForSelector('a[href*="/item/"]', { timeout: 30_000 }).catch(() => {});

    // Do a few lazy-load scrolls
    for (let i = 0; i < scrolls; i++) {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        //await page.waitForTimeout(1500 + Math.random() * 700);
    }

    // Scrape item cards: grab unique item links and derive title/price/image from nearby content
    const results = await page.evaluate((base) => {
        const anchors = Array.from(document.querySelectorAll('a[href*="/item/"]'));

        // dedupe by href
        const seen = new Set();
        const items = [];

        for (const a of anchors) {
            let href = a.getAttribute('href') || '';
            if (!href) continue;

            // Make absolute
            if (!href.startsWith('http')) {
                try {
                    href = new URL(href, base).toString();
                } catch {}
            }

            if (seen.has(href)) continue;
            seen.add(href);

            // Try to pull useful fields
            const linkText = (a.getAttribute('aria-label') || a.title || a.textContent || '').trim();

            // Crawl up to the nearest card-ish container to read price/title text if available
            let container = a.closest('li, article, div');
            let containerText = '';
            if (container) {
                containerText = container.textContent?.trim() || '';
            }

            const textBlob = [linkText, containerText].join(' \n ').replace(/\s+/g, ' ').trim();

            // Extract a best-effort price (USD $ or JPY ¥)
            const priceMatch = textBlob.match(/\$\s?\d[\d,]*/)?.[0] || textBlob.match(/¥\s?\d[\d,]*/)?.[0] || null;

            // Title guess = aria-label OR first line of link text
            let title = linkText || '';
            if (!title) {
                const firstLine = (a.textContent || '')
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean)[0];
                if (firstLine) title = firstLine;
            }

            // Image URL (prefer img inside the anchor)
            const imgEl = a.querySelector('img');
            const image = imgEl?.getAttribute('src') || imgEl?.getAttribute('data-src') || null;

            // Skip if we can’t find any meaningful text at all
            if (!title && !priceMatch) continue;

            items.push({
                title: title || null,
                price: priceMatch,
                url: href,
                image,
            });
        }

        return items;
    }, SITE.base);

    // Basic cleanup: remove obvious junk or incomplete rows
    const cleaned = results.filter((r) => r.url && (r.title || r.price)).slice(0, 60); // keep it small

    // Output
    console.log(`\nFound ${cleaned.length} items for "${keyword}" on Mercari ${site.toUpperCase()}:\n`);
    for (const it of cleaned) {
        console.log(`- ${it.title || '(no title)'} | ${it.price || '(no price)'}\n  ${it.url}\n`);
    }

    // Save to JSON
    const outPath = path.resolve(process.cwd(), `mercari_${site}_${keyword.replace(/\s+/g, '_')}.json`);
    fs.writeFileSync(outPath, JSON.stringify({ site, keyword, count: cleaned.length, items: cleaned }, null, 2));
    console.log(`Saved JSON: ${outPath}`);

    await browser.close();
})().catch((err) => {
    console.error('Error:', err?.message || err);
    process.exit(1);
});

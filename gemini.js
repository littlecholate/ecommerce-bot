// mercari-search.js

// Import the Puppeteer library
const puppeteer = require('puppeteer');

// Define the core function as async for using await
async function searchMercari(keyword) {
    // 1. Error Handling: Define keyword and sanitize it for the URL
    if (!keyword || typeof keyword !== 'string' || keyword.trim() === '') {
        console.error('Error: Please provide a valid search keyword.');
        return;
    }
    const encodedKeyword = encodeURIComponent(keyword.trim());

    // Mercari's search URL structure (simplified, may vary by region or updates)
    // We are assuming a structure like 'https://www.mercari.com/search/?keyword='
    const MERCARI_SEARCH_URL = `https://www.mercari.com/search/?keyword=${encodedKeyword}`;

    let browser;
    try {
        // 2. Minimum Viable: Launch a new browser instance
        // Use 'headless: true' for performance (default in newer Puppeteer)
        browser = await puppeteer.launch({
            // Optional: for local debugging, change to headless: false
            headless: 'new',
        });

        // Open a new page/tab
        const page = await browser.newPage();

        console.log(`Navigating to search results for: ${keyword}`);

        // Navigate to the pre-constructed search URL
        // We wait for the DOM content to be loaded before proceeding.
        await page.goto(MERCARI_SEARCH_URL, { waitUntil: 'domcontentloaded' });

        // 3. Clear Inline Detail Comments: Wait for a common product container selector
        // You'll need to inspect the Mercari page to find a reliable selector.
        // This is a common placeholder, as exact selectors change often.
        const productSelector = 'div[data-testid="item-grid"] > div:nth-child(1)';
        await page.waitForSelector(productSelector, { timeout: 5000 });

        console.log('Page loaded. Extracting product information...');

        // 4. Performance Optimization: Use page.evaluate to run all extraction in the browser context
        const products = await page.evaluate((selector) => {
            // This code runs inside the browser, where standard JS and DOM APIs work
            const productNodes = document.querySelectorAll(selector);
            const data = [];

            // Extract data from the first 5 products for a quick result
            for (let i = 0; i < Math.min(productNodes.length, 5); i++) {
                const node = productNodes[i];

                // Find and clean the product title and price text.
                // Selectors for title and price inside the main product node will be required.
                // Replace these selectors with Mercari's current structure.
                const titleElement = node.querySelector('h3 a');
                const priceElement = node.querySelector('p[data-testid="item-price"]');

                const title = titleElement ? titleElement.innerText.trim() : 'N/A Title';
                const price = priceElement ? priceElement.innerText.trim() : 'N/A Price';

                data.push({ title, price });
            }
            return data;
        }, productSelector.split(' ')[0]); // Pass the main product container selector

        // Output the results
        if (products.length > 0) {
            console.log(`\n--- Found ${products.length} Products for "${keyword}" ---`);
            products.forEach((p, index) => {
                console.log(`  ${index + 1}. Title: ${p.title} | Price: ${p.price}`);
            });
            console.log('-----------------------------------------------------');
        } else {
            console.log('No products found for the given keyword.');
        }
    } catch (error) {
        // 1. Error Handling: Log any errors during navigation or scraping
        console.error('An error occurred during the Puppeteer session:', error.message);
    } finally {
        // Close the browser, whether the process succeeded or failed
        if (browser) {
            await browser.close();
            console.log('\nBrowser closed.');
        }
    }
}

// Execute the function with your desired keyword (e.g., 'miku')
searchMercari('miku');

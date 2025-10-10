import { config } from 'dotenv';
import fs from 'fs/promises';
import path from 'node:path';
import cron from 'node-cron';
import { sendPriceChart } from '../utils/chart.js';

config(); // read variables in .env

const runScheduledTask = async (client) => {
    try {
        const filePath = path.join(process.cwd(), `configs/tracked-channels.json`);
        const data = JSON.parse(await fs.readFile(filePath, 'utf-8'));

        const crawler = client.mercari; // instance created in bot.js
        if (!crawler || crawler.busy) {
            console.log('⚠️ Crawler is not ready or busy. Try again in next round.');
            return;
        }

        for (const [channelId, { keywords, excluded, historyMessageId, onSaleMessageId, lastItemSold }] of Object.entries(data)) {
            const channel = await client.channels.fetch(channelId);
            // 2) Run the Mercari search for sold_out items and draw the diagram
            const sold_out_results = await crawler.search(keywords, excluded, { detectSold: true });

            if (!sold_out_results || sold_out_results.length === 0) {
                await channel.send('🔎 目前尚未發現成交紀錄');
            } else {
                const prices = sold_out_results.map((i) => Number(i.price));
                const avg = prices.reduce((a, b) => a + b, 0) / prices.length;

                const attachment = await sendPriceChart(prices);
                const historyMessage = await channel.messages.fetch(historyMessageId);
                await historyMessage.edit({
                    content: `📊 平均成交價格： **NT$ ${avg.toFixed(2)}**\n📈 歷史成交價格：`,
                    files: [attachment],
                });

                // Print out sold items during this hour
                const index = sold_out_results.findIndex((item) => item.title === lastItemSold.title);
                if (index !== 0) {
                    const top = sold_out_results.slice(0, index);
                    const lines = top.map((r, i) => {
                        const title = r.title ? r.title.replace(/\n+/g, ' ').slice(0, 120) : '(no title)';
                        return `${i + 1}. [${title}](${r.url})`;
                    });

                    await channel.send({
                        content: `${lines.join('\n')}`,
                        flags: 4,
                    });

                    data[channelId].lastItemSold = { url: sold_out_results[0].url, title: sold_out_results[0].title };
                }
            }

            // 3) Run the Mercari search for on_sale items and post results in the new channel
            const on_sale_results = await crawler.search(keywords, excluded, { detectSold: false });

            if (!on_sale_results || on_sale_results.length === 0) {
                await channel.send(`🔎 No results found for **${keywords}**.`);
                return;
            }

            // Limit the list to avoid overly long messages (Discord only support 2000 char in one message)
            const top = on_sale_results.slice(0, 15);
            const lines = top.map((r, i) => {
                const title = r.title ? r.title.replace(/\n+/g, ' ').slice(0, 120) : '(no title)';
                return `${i + 1}. [${title}](${r.url})`;
            });

            const onSaleMessage = await channel.messages.fetch(onSaleMessageId);
            await onSaleMessage.edit({
                content: `正在販售項目(由新到舊，每小時更新)：\nKeywords \`${keywords}\`\nExcluded \`${excluded}\`\n${lines.join(
                    '\n'
                )}\n`,
                flags: 4,
            });
        }

        await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (err) {
        console.error('[CRON] An unexpected error occurred:', err);
    }
};

export const startSchedulers = (client) => {
    // Schedule the command to run every hour at the 50-minute mark
    cron.schedule(
        '55 * * * *',
        () => {
            console.log('[CRON] Scheduled task running...');
            runScheduledTask(client);
        },
        {
            timezone: 'Asia/Taipei',
        }
    );
};

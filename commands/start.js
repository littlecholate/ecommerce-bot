import { config } from 'dotenv';
import { SlashCommandBuilder, ChannelType, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { sendPriceChart } from '../utils/chart.js';
import fs from 'fs/promises';
import path from 'node:path';

config(); // read variables in .env

// Setup command data
export const data = new SlashCommandBuilder()
    .setName('start')
    .setDescription('Start a channel to trace products')
    .addStringOption((option) => option.setName('name').setDescription('Name the channel').setRequired(true))
    .addStringOption((option) => option.setName('keywords').setDescription('Keywords to search').setRequired(true))
    .addStringOption((option) => option.setName('excluded').setDescription('Keywords to exclude').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels);

// Setup command execute function
export async function execute(interaction) {
    // Defer reply to prevent "interaction failed" if processing takes > 3s (Discord's policy)
    await interaction.deferReply({ flags: MessageFlags.SuppressEmbeds });

    const channelName = interaction.options.getString('name');
    const keywords = interaction.options.getString('keywords');
    const excluded = interaction.options.getString('excluded');

    const crawler = interaction.client.mercari; // instance created in bot.js
    if (!crawler || crawler.busy) {
        await newChannel.send('⚠️ Crawler is not ready or busy. Please try again in a moment.');
        return;
    }

    try {
        // 1) Create the text channel under the selected category
        const newChannel = await interaction.guild.channels.create({
            name: channelName,
            type: ChannelType.GuildText,
            parent: process.env.CHANNEL_ID, // This puts it under the category
        });
        const filePath = path.join(process.cwd(), `configs/tracked-channels.json`);
        let data = JSON.parse(await fs.readFile(filePath, 'utf8'));
        if (!data[newChannel.id]) data[newChannel.id] = { keywords: '', excluded: '', historyMessageId: '', onSaleMessageId: '' };
        data[newChannel.id].keywords = keywords;
        data[newChannel.id].excluded = excluded;
        await interaction.editReply({ content: `✅ Channel created successfully!` });

        // 2) Run the Mercari search for sold_out items and draw the diagram
        const sold_out_results = await crawler.search(keywords, excluded, { detectSold: true });

        if (!sold_out_results || sold_out_results.length === 0) {
            await newChannel.send('🔎 目前尚未發現成交紀錄');
        } else {
            const prices = sold_out_results.map((i) => Number(i.price));
            const avg = prices.reduce((a, b) => a + b, 0) / prices.length;

            const attachment = await sendPriceChart(prices);
            const historyMessage = await newChannel.send({
                content: `📊 平均成交價格： **NT$ ${avg.toFixed(2)}**\n📈 歷史成交價格：`,
                files: [attachment],
            });
            data[newChannel.id].historyMessageId = historyMessage.id;
            data[newChannel.id].lastItemSold = { url: sold_out_results[0].url, title: sold_out_results[0].title };
        }

        // 3) Run the Mercari search for on_sale items and post results in the new channel
        const on_sale_results = await crawler.search(keywords, excluded, { detectSold: false });

        if (!on_sale_results || on_sale_results.length === 0) {
            await newChannel.send(`🔎 No results found for **${keywords}**.`);
            return;
        }

        // Limit the list to avoid overly long messages (Discord only support 2000 char in one message)
        const top = on_sale_results.slice(0, 15);
        const lines = top.map((r, i) => {
            const title = r.title ? r.title.replace(/\n+/g, ' ').slice(0, 120) : '(no title)';
            return `${i + 1}. [${title}](${r.url})`;
        });

        const onSaleMessage = await newChannel.send({
            content: `正在販售項目(由新到舊，每小時更新)：\nKeywords \`${keywords}\`\nExcluded \`${excluded}\`\n${lines.join(
                '\n'
            )}\n`,
            flags: 4,
        });
        data[newChannel.id].onSaleMessageId = onSaleMessage.id;

        await newChannel.send('以下為新發現成交項目(每小時更新)：');

        await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (error) {
        console.error('❌ Command error:', error);
        await interaction.editReply({ content: '❌ Failed to create the channel or fetch results. Check my permissions!' });
    }
}

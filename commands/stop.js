import { config } from 'dotenv';
import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import fs from 'fs/promises';
import path from 'node:path';

config(); // read variables in .env

// Setup command data
export const data = new SlashCommandBuilder()
    .setName('stop')
    .setDescription('Stop tracing products')
    .addStringOption((opt) => opt.setName('channel').setDescription('Channel to stop').setRequired(true).setAutocomplete(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels);

// Setup command execute function
export async function execute(interaction) {
    const channelId = interaction.options.getString('channel');

    await interaction.deferReply(); // in case it takes time

    const targetChannel = interaction.guild.channels.cache.get(channelId);
    if (!targetChannel) {
        return interaction.editReply('❌ Could not resolve the channel you selected.');
    }
    // Hard validation: only allow deletion if the channel is under CATEGORY_ID
    if (targetChannel.type !== ChannelType.GuildText || targetChannel.parentId !== process.env.CHANNEL_ID) {
        return interaction.editReply('⛔ You can only stop channels in the allowed category.');
    }

    try {
        // 1. Delete the Discord channel
        await targetChannel.delete('Stopped by /stop command');

        // 2. Remove from tracked-channels.json
        const filePath = path.join(process.cwd(), `configs/tracked-channels.json`);
        let data = JSON.parse(await fs.readFile(filePath, 'utf8'));
        if (data[channelId]) {
            delete data[channelId];
            await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
        }

        await interaction.editReply({ content: `✅ Channel removed successfully!` });
    } catch (error) {
        console.error('❌ /stop error:', error);
        await interaction.editReply('❌ Failed to stop: could not delete the channel or update tracking file.');
    }
}

// Autocomplete: show ONLY text channels under the allowed category
export async function autocomplete(interaction) {
    const focused = interaction.options.getFocused()?.toLowerCase() ?? '';
    const channels = interaction.guild.channels.cache
        .filter((c) => c.type === ChannelType.GuildText && c.parentId === process.env.CHANNEL_ID)
        .sort((a, b) => a.name.localeCompare(b.name));

    const choices = [];
    for (const ch of channels.values()) {
        const label = `#${ch.name}`;
        if (!focused || label.toLowerCase().includes(focused)) {
            choices.push({ name: label, value: ch.id });
            if (choices.length >= 25) break; // Discord limit
        }
    }

    await interaction.respond(choices);
}

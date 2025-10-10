import { config } from 'dotenv';
import { Client, Events, Collection, GatewayIntentBits, Partials, MessageFlags } from 'discord.js';
import fs from 'fs/promises';
import path from 'node:path';
import { MercariCrawler } from './utils/mercari.js';
import { startSchedulers } from './utils/scheduler.js';

config(); // read variables in .env

// Discord client instance setup
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
    ],
    partials: [Partials.Message, Partials.Channel, Partials.User, Partials.GuildMember],
});
client.commands = new Collection();

// Read all the commands in command folder
const commandFiles = (await fs.readdir('./commands')).filter((file) => file.endsWith('.js'));
await Promise.all(
    commandFiles.map(async (file) => {
        const command = await import(`./commands/${file}`); // dynamic ESM import
        client.commands.set(command.data.name, command);
    })
);

// Create crawler instance as soon as the process starts (before login)
client.mercari = new MercariCrawler({ detectSold: true });

// When the client is ready to be online, run this code (only once).
client.once(Events.ClientReady, async () => {
    console.log(`Ready! Logged in as ${client.user.tag}`);
    try {
        await client.mercari.initialize();
    } catch (err) {
        console.error('Failed to init Mercari crawler:', err);
    }
    // only called once when the bot successfully connects, preventing multiple instances of your cron jobs
    startSchedulers(client);
});

client.on(Events.ChannelDelete, async (channel) => {
    try {
        // Only care about guild text channels that were under the target category
        const TARGET_CATEGORY_ID = '1424071292373700710';

        // Some channel objects can be partial; parentId may be undefined if it was never cached
        const parentId = channel?.parentId ?? channel?.parent?.id ?? null;
        if (!parentId || parentId !== TARGET_CATEGORY_ID) return;

        console.log(`[ChannelDelete] ${channel.id} (${channel.name}) was deleted under target category.`);

        // === Example process: remove the channel from your tracked list JSON ===
        const filePath = path.join(process.cwd(), `configs/tracked-channels.json`);
        let data = JSON.parse(await fs.readFile(filePath, 'utf8'));
        if (data[channel.id]) {
            delete data[channel.id];
            await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
        }
    } catch (err) {
        console.error('[ChannelDelete] Cleanup error:', err);
    }
});

// ===== Interaction Handlers =====
client.on(Events.InteractionCreate, async (interaction) => {
    try {
        if (interaction.isAutocomplete()) {
            await handleAutocomplete(interaction);
        } else if (interaction.isChatInputCommand()) {
            await handleSlashCommand(interaction);
        }
    } catch (error) {
        console.error(`❌ Error handling interaction:`, error);
    }
});

// ===== Slash Command Execution =====
async function handleSlashCommand(interaction) {
    const command = client.commands.get(interaction.commandName);
    if (!command) return;

    try {
        await command.execute(interaction);
    } catch (error) {
        console.error(error);
        if (!interaction.replied) {
            await interaction.reply({ content: '❌ Error executing command.', flags: MessageFlags.Ephemeral });
        }
    }
}

// ===== Autocomplete Execution =====
async function handleAutocomplete(interaction) {
    const command = client.commands.get(interaction.commandName);
    if (!command || typeof command.autocomplete !== 'function') return;

    try {
        await command.autocomplete(interaction);
    } catch (error) {
        console.error(`❌ Autocomplete error for ${interaction.commandName}:`, error);
        await interaction.respond([]); // return no choices if error
    }
}

// Graceful shutdown
const shutdown = async () => {
    try {
        if (client?.mercari) await client.mercari.close();
    } catch (e) {}
    process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Log in to Discord with your client's token
client.login(process.env.DISCORD_TOKEN);

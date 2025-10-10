import { SlashCommandBuilder } from 'discord.js';

// Setup command data
export const data = new SlashCommandBuilder()
    .setName('template')
    .setDescription('Slash command template')
    .addStringOption((option) => option.setName('name').setDescription('Name the command').setRequired(true));

// Setup command llm execute function
export async function execute(interaction) {
    const name = interaction.options.getString('name');

    await interaction.deferReply(); // in case it takes time

    try {
        const reply = '⚠️ No response.';

        // Send back to user
        await interaction.editReply(reply);
    } catch (error) {
        console.error('❌ Command error:', error);
        await interaction.editReply('❌ Failed to fetch reply.');
    }
}

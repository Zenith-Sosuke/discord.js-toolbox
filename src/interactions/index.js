'use strict';

/**
 * @module interactions
 * Slash command registration and interaction-handling helpers.
 */

/**
 * Registers application commands, but only if they differ from what's
 * already registered — avoids needless re-registration (and the brief
 * window where commands disappear/reappear) on every bot restart.
 *
 * Comparison is based on name, description, type, and a JSON-stringified
 * options array, which is good enough to catch real changes without
 * false positives from Discord's own key ordering.
 *
 * @param {import('discord.js').ApplicationCommandManager} commandManager - e.g. `client.application.commands` or `guild.commands`.
 * @param {Array<object>} commands - Array of command data (the same shape you'd pass to `.set()`).
 * @returns {Promise<{ changed: boolean, before: number, after: number }>}
 */
async function syncCommands(commandManager, commands) {
  const existing = await commandManager.fetch();
  const existingSignatures = new Set(
    existing.map((cmd) => _commandSignature({ name: cmd.name, description: cmd.description, type: cmd.type, options: cmd.options })),
  );
  const incomingSignatures = new Set(commands.map((cmd) => _commandSignature(cmd)));

  const sameSize = existing.size === commands.length;
  const allMatch = sameSize && [...incomingSignatures].every((sig) => existingSignatures.has(sig));

  if (allMatch) {
    return { changed: false, before: existing.size, after: existing.size };
  }

  await commandManager.set(commands);
  return { changed: true, before: existing.size, after: commands.length };
}

function _commandSignature(cmd) {
  return JSON.stringify({
    name: cmd.name,
    description: cmd.description ?? '',
    type: cmd.type ?? 1,
    options: cmd.options ?? [],
  });
}

/**
 * Builds a subcommand router so you can map `interaction.options.getSubcommand()`
 * straight to a handler function without writing a switch statement by hand.
 *
 * @param {Record<string, (interaction: import('discord.js').ChatInputCommandInteraction) => any>} handlers
 * @param {object} [options]
 * @param {(interaction: import('discord.js').ChatInputCommandInteraction, subcommand: string) => any} [options.onUnknown]
 *   Called if the subcommand has no matching handler. Defaults to throwing.
 * @returns {(interaction: import('discord.js').ChatInputCommandInteraction) => Promise<any>}
 *
 * @example
 * const route = createSubcommandRouter({
 *   add: (i) => i.reply('added'),
 *   remove: (i) => i.reply('removed'),
 * });
 * // in your command's execute():
 * await route(interaction);
 */
function createSubcommandRouter(handlers, options = {}) {
  const { onUnknown } = options;
  return async function route(interaction) {
    const subcommand = interaction.options.getSubcommand(false);
    const handler = subcommand ? handlers[subcommand] : undefined;

    if (!handler) {
      if (onUnknown) return onUnknown(interaction, subcommand);
      throw new Error(`No handler registered for subcommand "${subcommand}".`);
    }

    return handler(interaction);
  };
}

/**
 * Defers an interaction reply, swallowing the "Unknown interaction" /
 * "already acknowledged" errors that happen when Discord's 3-second
 * window is missed or the interaction was already replied to elsewhere.
 *
 * @param {import('discord.js').RepliableInteraction} interaction
 * @param {object} [options]
 * @param {boolean} [options.ephemeral=false]
 * @returns {Promise<boolean>} true if the defer succeeded
 */
async function safeDefer(interaction, options = {}) {
  const { ephemeral = false } = options;
  if (interaction.deferred || interaction.replied) return true;
  try {
    await interaction.deferReply({ ephemeral });
    return true;
  } catch {
    return false;
  }
}

/**
 * Replies to an interaction, automatically choosing reply/editReply/followUp
 * based on the interaction's current state. Use this when you're not sure
 * whether the interaction has already been deferred or replied to (e.g.
 * inside shared error-handling code).
 *
 * @param {import('discord.js').RepliableInteraction} interaction
 * @param {object} payload - Same shape you'd pass to interaction.reply().
 * @returns {Promise<boolean>} true if a response was sent
 */
async function safeRespond(interaction, payload) {
  try {
    if (interaction.deferred) {
      await interaction.editReply(payload);
    } else if (interaction.replied) {
      await interaction.followUp(payload);
    } else {
      await interaction.reply(payload);
    }
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  syncCommands,
  createSubcommandRouter,
  safeDefer,
  safeRespond,
};

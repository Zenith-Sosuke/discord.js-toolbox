'use strict';

/**
 * @module webhooks
 * Webhook helpers for logging/relay-style bots.
 */

/**
 * Caches webhooks per channel and creates one if the channel doesn't
 * already have one matching the given name. Avoids hitting the "max 15
 * webhooks per channel" limit from re-creating one on every restart.
 */
class WebhookCache {
  /**
   * @param {object} [options]
   * @param {string} [options.name='Bot Logs'] - Name used when creating new webhooks.
   * @param {string} [options.avatarUrl] - Avatar used when creating new webhooks.
   */
  constructor(options = {}) {
    this.name = options.name ?? 'Bot Logs';
    this.avatarUrl = options.avatarUrl;
    this._cache = new Map(); // channelId -> Webhook
  }

  /**
   * Gets an existing webhook for a channel, or creates one if none exists
   * yet that was made by this bot with the configured name.
   * @param {import('discord.js').TextChannel} channel
   * @returns {Promise<import('discord.js').Webhook|null>} null if the bot lacks ManageWebhooks
   */
  async getOrCreate(channel) {
    if (this._cache.has(channel.id)) return this._cache.get(channel.id);

    try {
      const existing = await channel.fetchWebhooks();
      let webhook = existing.find((wh) => wh.name === this.name && wh.owner?.id === channel.client.user.id);

      if (!webhook) {
        webhook = await channel.createWebhook({
          name: this.name,
          avatar: this.avatarUrl,
        });
      }

      this._cache.set(channel.id, webhook);
      return webhook;
    } catch {
      return null;
    }
  }

  /**
   * Clears the cached webhook for a channel (e.g. after a 404/deleted webhook error).
   * @param {string} channelId
   */
  invalidate(channelId) {
    this._cache.delete(channelId);
  }
}

/**
 * Sends a payload through a webhook, retrying once with a fresh webhook
 * if the cached one was deleted (Discord returns 10015 Unknown Webhook).
 *
 * @param {WebhookCache} webhookCache
 * @param {import('discord.js').TextChannel} channel
 * @param {object} payload - Same shape as webhook.send() (content, embeds, username, avatarURL, etc).
 * @returns {Promise<{ success: boolean, error: string|null }>}
 */
async function safeSendWebhook(webhookCache, channel, payload) {
  const webhook = await webhookCache.getOrCreate(channel);
  if (!webhook) {
    return { success: false, error: 'Could not get or create a webhook (missing ManageWebhooks permission?).' };
  }

  try {
    await webhook.send(payload);
    return { success: true, error: null };
  } catch (err) {
    if (err.code === 10015) {
      webhookCache.invalidate(channel.id);
      const fresh = await webhookCache.getOrCreate(channel);
      if (!fresh) return { success: false, error: 'Webhook was deleted and could not be recreated.' };
      try {
        await fresh.send(payload);
        return { success: true, error: null };
      } catch (retryErr) {
        return { success: false, error: retryErr.message };
      }
    }
    return { success: false, error: err.message };
  }
}

module.exports = {
  WebhookCache,
  safeSendWebhook,
};

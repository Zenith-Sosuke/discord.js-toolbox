'use strict';

/**
 * @module antispam
 * Lightweight, in-memory spam detection helpers.
 *
 * These are heuristics, not a full anti-spam system — they tell you "this
 * looks spammy" so you can decide what to do (warn, mute, delete). Nothing
 * here touches the Discord API directly; pair it with the `moderation`
 * module for the actual enforcement action.
 */

/**
 * Tracks message frequency per user and flags users who exceed a
 * messages-per-window threshold. Useful for catching fast message spam.
 */
class FrequencyTracker {
  /**
   * @param {object} [options]
   * @param {number} [options.windowMs=10000] - Sliding window size in ms.
   * @param {number} [options.maxMessages=5] - Messages allowed within the window.
   */
  constructor(options = {}) {
    this.windowMs = options.windowMs ?? 10_000;
    this.maxMessages = options.maxMessages ?? 5;
    this._timestamps = new Map(); // key -> number[]
  }

  /**
   * Records a message for a user and reports whether they've exceeded the limit.
   * @param {string} key - Usually `${guildId}:${userId}`.
   * @returns {{ spamming: boolean, count: number, limit: number }}
   */
  hit(key) {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const list = (this._timestamps.get(key) ?? []).filter((t) => t > cutoff);
    list.push(now);
    this._timestamps.set(key, list);

    return { spamming: list.length > this.maxMessages, count: list.length, limit: this.maxMessages };
  }

  /**
   * Clears tracked timestamps for a key.
   * @param {string} key
   */
  reset(key) {
    this._timestamps.delete(key);
  }
}

/**
 * Tracks recent message content per user and flags repeated/duplicate
 * messages sent in quick succession.
 */
class DuplicateTracker {
  /**
   * @param {object} [options]
   * @param {number} [options.windowMs=30000] - How long to remember recent messages.
   * @param {number} [options.threshold=3] - How many duplicates trigger a flag.
   */
  constructor(options = {}) {
    this.windowMs = options.windowMs ?? 30_000;
    this.threshold = options.threshold ?? 3;
    this._history = new Map(); // key -> { content, timestamp }[]
  }

  /**
   * Records a message and reports whether it's a repeated duplicate.
   * @param {string} key - Usually `${guildId}:${userId}`.
   * @param {string} content - Message content (will be normalized for comparison).
   * @returns {{ duplicate: boolean, count: number, threshold: number }}
   */
  hit(key, content) {
    const normalized = content.trim().toLowerCase();
    const now = Date.now();
    const cutoff = now - this.windowMs;

    const list = (this._history.get(key) ?? []).filter((entry) => entry.timestamp > cutoff);
    list.push({ content: normalized, timestamp: now });
    this._history.set(key, list);

    const count = list.filter((entry) => entry.content === normalized && normalized.length > 0).length;
    return { duplicate: count >= this.threshold, count, threshold: this.threshold };
  }

  /**
   * Clears tracked history for a key.
   * @param {string} key
   */
  reset(key) {
    this._history.delete(key);
  }
}

/**
 * Checks a message for excessive mentions (users, roles, or @everyone/@here).
 * Stateless — call this directly on each message, no tracker needed.
 * @param {import('discord.js').Message} message
 * @param {object} [options]
 * @param {number} [options.maxMentions=5] - Combined user+role mention limit.
 * @param {boolean} [options.blockEveryone=true] - Flag @everyone/@here mentions.
 * @returns {{ flagged: boolean, reason: string|null, mentionCount: number }}
 */
function checkMentionSpam(message, options = {}) {
  const { maxMentions = 5, blockEveryone = true } = options;

  if (blockEveryone && message.mentions?.everyone) {
    return { flagged: true, reason: 'Message mentions @everyone or @here.', mentionCount: message.mentions.users.size + message.mentions.roles.size };
  }

  const mentionCount = (message.mentions?.users?.size ?? 0) + (message.mentions?.roles?.size ?? 0);
  if (mentionCount > maxMentions) {
    return { flagged: true, reason: `Message contains ${mentionCount} mentions (limit ${maxMentions}).`, mentionCount };
  }

  return { flagged: false, reason: null, mentionCount };
}

/**
 * Checks a message for excessive capitalization ("shouting").
 * Stateless — call this directly on each message.
 * @param {string} content
 * @param {object} [options]
 * @param {number} [options.minLength=10] - Ignore short messages.
 * @param {number} [options.threshold=0.7] - Fraction of letters that must be uppercase to flag.
 * @returns {{ flagged: boolean, ratio: number }}
 */
function checkCapsSpam(content, options = {}) {
  const { minLength = 10, threshold = 0.7 } = options;
  const letters = content.replace(/[^a-zA-Z]/g, '');

  if (letters.length < minLength) return { flagged: false, ratio: 0 };

  const upper = letters.replace(/[^A-Z]/g, '').length;
  const ratio = upper / letters.length;
  return { flagged: ratio >= threshold, ratio };
}

/**
 * Checks a message for excessive links, useful for catching invite/ad spam.
 * Stateless — call this directly on each message.
 * @param {string} content
 * @param {object} [options]
 * @param {number} [options.maxLinks=2]
 * @returns {{ flagged: boolean, linkCount: number }}
 */
function checkLinkSpam(content, options = {}) {
  const { maxLinks = 2 } = options;
  const matches = content.match(/https?:\/\/\S+/gi) ?? [];
  return { flagged: matches.length > maxLinks, linkCount: matches.length };
}

module.exports = {
  FrequencyTracker,
  DuplicateTracker,
  checkMentionSpam,
  checkCapsSpam,
  checkLinkSpam,
};

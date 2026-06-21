'use strict';

/**
 * @module guildConfig
 * Per-guild settings cache with schema defaults.
 *
 * Works against any store exposing get(key, default) and set(key, value) —
 * pass an instance from the `database` module, or your own adapter.
 * Settings are merged with your schema's defaults on read, so adding a new
 * config field later doesn't require a migration for existing guilds.
 */

/**
 * @typedef {{get: (key: string, def?: any) => any, set: (key: string, value: any) => void}} ConfigStore
 */

/**
 * Creates a guild config manager.
 *
 * @param {ConfigStore} store
 * @param {Record<string, any>} defaults - Default values for every known setting.
 * @param {object} [options]
 * @param {(key: string, value: any, defaults: Record<string, any>) => boolean} [options.validate]
 *   Called before every set() with (key, value, defaults). Return false to reject the write.
 * @returns {GuildConfigManager}
 *
 * @example
 * const config = createGuildConfig(store, {
 *   prefix: '!',
 *   welcomeChannelId: null,
 *   autoRole: null,
 *   modLogChannelId: null,
 * });
 *
 * const prefix = config.get(guildId, 'prefix');
 * config.set(guildId, 'prefix', '?');
 */
function createGuildConfig(store, defaults, options = {}) {
  return new GuildConfigManager(store, defaults, options);
}

class GuildConfigManager {
  constructor(store, defaults, options = {}) {
    this.store = store;
    this.defaults = defaults;
    this.validate = options.validate ?? null;
  }

  _key(guildId) {
    return `guildConfig:${guildId}`;
  }

  /**
   * Gets the full config for a guild, merged with defaults.
   * @param {string} guildId
   * @returns {Record<string, any>}
   */
  getAll(guildId) {
    const stored = this.store.get(this._key(guildId)) ?? {};
    return { ...this.defaults, ...stored };
  }

  /**
   * Gets a single setting for a guild, falling back to its default.
   * @param {string} guildId
   * @param {string} settingKey
   * @returns {any}
   */
  get(guildId, settingKey) {
    const stored = this.store.get(this._key(guildId)) ?? {};
    return settingKey in stored ? stored[settingKey] : this.defaults[settingKey];
  }

  /**
   * Sets a single setting for a guild.
   * @param {string} guildId
   * @param {string} settingKey
   * @param {any} value
   * @returns {{ success: boolean, error: string|null }}
   */
  set(guildId, settingKey, value) {
    if (!(settingKey in this.defaults)) {
      return { success: false, error: `Unknown setting "${settingKey}". No default is registered for it.` };
    }
    if (this.validate && !this.validate(settingKey, value, this.defaults)) {
      return { success: false, error: `Invalid value for setting "${settingKey}".` };
    }
    const stored = this.store.get(this._key(guildId)) ?? {};
    stored[settingKey] = value;
    this.store.set(this._key(guildId), stored);
    return { success: true, error: null };
  }

  /**
   * Sets multiple settings at once.
   * @param {string} guildId
   * @param {Record<string, any>} updates
   * @returns {{ success: boolean, error: string|null, applied: string[] }}
   */
  setMany(guildId, updates) {
    const applied = [];
    for (const [settingKey, value] of Object.entries(updates)) {
      const result = this.set(guildId, settingKey, value);
      if (!result.success) return { success: false, error: result.error, applied };
      applied.push(settingKey);
    }
    return { success: true, error: null, applied };
  }

  /**
   * Resets a single setting back to its default by removing the override.
   * @param {string} guildId
   * @param {string} settingKey
   * @returns {void}
   */
  reset(guildId, settingKey) {
    const stored = this.store.get(this._key(guildId)) ?? {};
    delete stored[settingKey];
    this.store.set(this._key(guildId), stored);
  }

  /**
   * Resets every setting for a guild back to defaults.
   * @param {string} guildId
   * @returns {void}
   */
  resetAll(guildId) {
    this.store.set(this._key(guildId), {});
  }
}

module.exports = {
  createGuildConfig,
  GuildConfigManager,
};

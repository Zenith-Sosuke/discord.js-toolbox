'use strict';

/**
 * @module economy
 * Currency/economy helpers for Discord bots.
 *
 * Works against any store object that exposes get(key, default) and
 * set(key, value) — pass an instance from the `database` module, or your
 * own adapter. Nothing in here is tied to JSONStore specifically.
 *
 * Balances are stored per `${guildId}:${userId}` key by default so a
 * single store can back a multi-guild bot without collisions.
 */

/**
 * @typedef {{get: (key: string, def?: any) => any, set: (key: string, value: any) => void}} EconomyStore
 */

function _key(guildId, userId) {
  return guildId ? `${guildId}:${userId}` : userId;
}

/**
 * Creates a scoped economy manager backed by the given store.
 * @param {EconomyStore} store
 * @param {object} [options]
 * @param {number} [options.startingBalance=0] - Balance new users start with.
 * @param {number} [options.dailyAmount=100] - Default payout for claimDaily.
 * @param {number} [options.weeklyAmount=500] - Default payout for claimWeekly.
 * @returns {EconomyManager}
 */
function createEconomy(store, options = {}) {
  const { startingBalance = 0, dailyAmount = 100, weeklyAmount = 500 } = options;
  return new EconomyManager(store, { startingBalance, dailyAmount, weeklyAmount });
}

class EconomyManager {
  constructor(store, { startingBalance, dailyAmount, weeklyAmount }) {
    this.store = store;
    this.startingBalance = startingBalance;
    this.dailyAmount = dailyAmount;
    this.weeklyAmount = weeklyAmount;
  }

  /**
   * Gets a user's balance, creating the account with the starting balance if absent.
   * @param {string} userId
   * @param {string} [guildId]
   * @returns {number}
   */
  getBalance(userId, guildId) {
    const key = _key(guildId, userId);
    const account = this.store.get(key);
    if (account === undefined) {
      this.store.set(key, { balance: this.startingBalance });
      return this.startingBalance;
    }
    return account.balance ?? this.startingBalance;
  }

  /**
   * Sets a user's balance directly. Negative values are clamped to 0.
   * @param {string} userId
   * @param {number} amount
   * @param {string} [guildId]
   * @returns {number} the new balance
   */
  setBalance(userId, amount, guildId) {
    const key = _key(guildId, userId);
    const account = this.store.get(key) ?? {};
    const balance = Math.max(0, Math.floor(amount));
    this.store.set(key, { ...account, balance });
    return balance;
  }

  /**
   * Adds (or subtracts, with a negative amount) to a user's balance.
   * Balance never goes below 0.
   * @param {string} userId
   * @param {number} amount
   * @param {string} [guildId]
   * @returns {number} the new balance
   */
  addBalance(userId, amount, guildId) {
    const current = this.getBalance(userId, guildId);
    return this.setBalance(userId, current + amount, guildId);
  }

  /**
   * Checks if a user can afford an amount without modifying their balance.
   * @param {string} userId
   * @param {number} amount
   * @param {string} [guildId]
   * @returns {boolean}
   */
  canAfford(userId, amount, guildId) {
    return this.getBalance(userId, guildId) >= amount;
  }

  /**
   * Attempts to deduct an amount from a user's balance.
   * Fails (returns success: false) instead of going negative.
   * @param {string} userId
   * @param {number} amount
   * @param {string} [guildId]
   * @returns {{ success: boolean, balance: number, error: string|null }}
   */
  withdraw(userId, amount, guildId) {
    if (amount <= 0) return { success: false, balance: this.getBalance(userId, guildId), error: 'Amount must be positive.' };
    const current = this.getBalance(userId, guildId);
    if (current < amount) {
      return { success: false, balance: current, error: 'Insufficient balance.' };
    }
    const balance = this.setBalance(userId, current - amount, guildId);
    return { success: true, balance, error: null };
  }

  /**
   * Deposits an amount into a user's balance.
   * @param {string} userId
   * @param {number} amount
   * @param {string} [guildId]
   * @returns {{ success: boolean, balance: number, error: string|null }}
   */
  deposit(userId, amount, guildId) {
    if (amount <= 0) return { success: false, balance: this.getBalance(userId, guildId), error: 'Amount must be positive.' };
    const balance = this.addBalance(userId, amount, guildId);
    return { success: true, balance, error: null };
  }

  /**
   * Transfers an amount from one user to another. Atomic from the caller's
   * perspective: either both sides update or neither does.
   * @param {string} fromUserId
   * @param {string} toUserId
   * @param {number} amount
   * @param {string} [guildId]
   * @returns {{ success: boolean, fromBalance: number, toBalance: number, error: string|null }}
   */
  transfer(fromUserId, toUserId, amount, guildId) {
    if (amount <= 0) {
      return { success: false, fromBalance: this.getBalance(fromUserId, guildId), toBalance: this.getBalance(toUserId, guildId), error: 'Amount must be positive.' };
    }
    if (fromUserId === toUserId) {
      return { success: false, fromBalance: this.getBalance(fromUserId, guildId), toBalance: this.getBalance(toUserId, guildId), error: 'Cannot transfer to yourself.' };
    }
    const fromCurrent = this.getBalance(fromUserId, guildId);
    if (fromCurrent < amount) {
      return { success: false, fromBalance: fromCurrent, toBalance: this.getBalance(toUserId, guildId), error: 'Insufficient balance.' };
    }
    const fromBalance = this.setBalance(fromUserId, fromCurrent - amount, guildId);
    const toBalance = this.addBalance(toUserId, amount, guildId);
    return { success: true, fromBalance, toBalance, error: null };
  }

  /**
   * Claims a daily reward if the cooldown has elapsed.
   * @param {string} userId
   * @param {string} [guildId]
   * @param {number} [amount] - Overrides the default dailyAmount.
   * @returns {{ success: boolean, amount: number, balance: number, nextClaimAt: number|null, error: string|null }}
   */
  claimDaily(userId, guildId, amount = this.dailyAmount) {
    return this._claim(userId, guildId, 'lastDaily', 86_400_000, amount);
  }

  /**
   * Claims a weekly reward if the cooldown has elapsed.
   * @param {string} userId
   * @param {string} [guildId]
   * @param {number} [amount] - Overrides the default weeklyAmount.
   * @returns {{ success: boolean, amount: number, balance: number, nextClaimAt: number|null, error: string|null }}
   */
  claimWeekly(userId, guildId, amount = this.weeklyAmount) {
    return this._claim(userId, guildId, 'lastWeekly', 604_800_000, amount);
  }

  _claim(userId, guildId, field, intervalMs, amount) {
    const key = _key(guildId, userId);
    const account = this.store.get(key) ?? { balance: this.startingBalance };
    const last = account[field] ?? 0;
    const now = Date.now();
    const elapsed = now - last;

    if (elapsed < intervalMs) {
      return {
        success: false,
        amount: 0,
        balance: account.balance ?? this.startingBalance,
        nextClaimAt: last + intervalMs,
        error: 'Claim is still on cooldown.',
      };
    }

    const balance = Math.max(0, Math.floor((account.balance ?? this.startingBalance) + amount));
    this.store.set(key, { ...account, balance, [field]: now });

    return { success: true, amount, balance, nextClaimAt: now + intervalMs, error: null };
  }

  /**
   * Returns the top N balances for a guild, sorted descending.
   * Only ranks accounts whose key matches the given guildId prefix, so
   * call this once per guild rather than globally.
   * @param {string} guildId
   * @param {number} [limit=10]
   * @returns {{ userId: string, balance: number }[]}
   */
  leaderboard(guildId, limit = 10) {
    const all = this.store.all ? this.store.all() : {};
    const prefix = `${guildId}:`;
    const entries = [];

    for (const key of Object.keys(all)) {
      if (!key.startsWith(prefix)) continue;
      const userId = key.slice(prefix.length);
      const balance = all[key]?.balance ?? 0;
      entries.push({ userId, balance });
    }

    entries.sort((a, b) => b.balance - a.balance);
    return entries.slice(0, limit);
  }
}

module.exports = {
  createEconomy,
  EconomyManager,
};

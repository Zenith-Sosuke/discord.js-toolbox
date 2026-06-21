'use strict';

const fs = require('fs');
const path = require('path');

/**
 * @module database
 * Lightweight persistence layer for Discord bots.
 *
 * Ships with a zero-dependency JSON file driver (atomic writes, debounced
 * flush to disk) that's good enough for small/medium bots. Anything that
 * implements the same get/set/has/delete/all interface can be dropped in
 * instead (e.g. a SQLite or Mongo wrapper you write yourself), since the
 * economy module and anything else built on top of JSONStore only calls
 * those five methods.
 */

/**
 * A single JSON-file-backed key/value store.
 * Writes are batched and flushed on a short debounce so bursts of
 * set() calls (e.g. economy transactions) don't hit the disk on every call.
 */
class JSONStore {
  /**
   * @param {string} filePath - Path to the JSON file (created if missing).
   * @param {object} [options]
   * @param {number} [options.flushDelay=250] - ms to wait before writing to disk.
   * @param {boolean} [options.pretty=false] - Pretty-print the JSON on disk.
   */
  constructor(filePath, options = {}) {
    this.filePath = path.resolve(filePath);
    this.flushDelay = options.flushDelay ?? 250;
    this.pretty = options.pretty ?? false;

    this._data = {};
    this._dirty = false;
    this._flushTimer = null;
    this._writing = false;

    this._load();
  }

  _load() {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      this._data = JSON.parse(raw);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      // File doesn't exist yet — start with an empty store and create it.
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      this._data = {};
      this._writeSync();
    }
  }

  _writeSync() {
    const json = this.pretty ? JSON.stringify(this._data, null, 2) : JSON.stringify(this._data);
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, json, 'utf8');
    fs.renameSync(tmpPath, this.filePath); // atomic on same filesystem
  }

  _scheduleFlush() {
    this._dirty = true;
    if (this._flushTimer) return;
    this._flushTimer = setTimeout(() => {
      this._flushTimer = null;
      if (this._dirty) {
        this._dirty = false;
        this._writeSync();
      }
    }, this.flushDelay);
  }

  /**
   * Gets a value by key.
   * @param {string} key
   * @param {*} [defaultValue]
   * @returns {*}
   */
  get(key, defaultValue = undefined) {
    return key in this._data ? this._data[key] : defaultValue;
  }

  /**
   * Sets a value by key. Flush to disk is debounced.
   * @param {string} key
   * @param {*} value
   * @returns {void}
   */
  set(key, value) {
    this._data[key] = value;
    this._scheduleFlush();
  }

  /**
   * Checks if a key exists.
   * @param {string} key
   * @returns {boolean}
   */
  has(key) {
    return key in this._data;
  }

  /**
   * Deletes a key.
   * @param {string} key
   * @returns {boolean} true if the key existed
   */
  delete(key) {
    const existed = key in this._data;
    delete this._data[key];
    if (existed) this._scheduleFlush();
    return existed;
  }

  /**
   * Returns the entire store as a plain object. Do not mutate the result directly.
   * @returns {Record<string, *>}
   */
  all() {
    return this._data;
  }

  /**
   * Atomically reads, transforms, and writes back a value.
   * Useful for counters/balances where you need read-modify-write safety
   * within a single synchronous tick (e.g. between awaits).
   * @param {string} key
   * @param {(current: *) => *} fn - Receives current value (or undefined), returns new value.
   * @returns {*} the new value
   */
  update(key, fn) {
    const next = fn(this._data[key]);
    this._data[key] = next;
    this._scheduleFlush();
    return next;
  }

  /**
   * Forces an immediate synchronous write to disk, bypassing the debounce.
   * Call this before process exit to avoid losing buffered writes.
   * @returns {void}
   */
  flush() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
    this._dirty = false;
    this._writeSync();
  }
}

/**
 * Creates a JSONStore and wires up flush-on-exit handlers so buffered
 * writes aren't lost when the process terminates.
 * @param {string} filePath
 * @param {object} [options] - Same options as JSONStore.
 * @returns {JSONStore}
 */
function createStore(filePath, options = {}) {
  const store = new JSONStore(filePath, options);

  const flushAndExit = () => {
    try {
      store.flush();
    } catch {
      // best-effort, we're exiting anyway
    }
  };

  process.once('exit', flushAndExit);
  process.once('SIGINT', () => {
    flushAndExit();
    process.exit(0);
  });
  process.once('SIGTERM', () => {
    flushAndExit();
    process.exit(0);
  });

  return store;
}

/**
 * A namespaced view over any store implementing get/set/has/delete/all.
 * Prefixes every key so multiple features can share one underlying store
 * without colliding (e.g. `economy:` vs `guildConfig:`).
 * @param {{get: Function, set: Function, has: Function, delete: Function, all: Function}} store
 * @param {string} prefix
 * @returns {{get: Function, set: Function, has: Function, delete: Function, all: Function, update: Function}}
 */
function namespace(store, prefix) {
  const ns = `${prefix}:`;
  return {
    get: (key, defaultValue) => store.get(ns + key, defaultValue),
    set: (key, value) => store.set(ns + key, value),
    has: (key) => store.has(ns + key),
    delete: (key) => store.delete(ns + key),
    update: (key, fn) =>
      store.update
        ? store.update(ns + key, fn)
        : (() => {
            const next = fn(store.get(ns + key));
            store.set(ns + key, next);
            return next;
          })(),
    all: () => {
      const out = {};
      const everything = store.all();
      for (const key of Object.keys(everything)) {
        if (key.startsWith(ns)) out[key.slice(ns.length)] = everything[key];
      }
      return out;
    },
  };
}

module.exports = {
  JSONStore,
  createStore,
  namespace,
};

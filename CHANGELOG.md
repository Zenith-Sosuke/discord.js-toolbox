# Changelog

All notable changes to `discord.js-toolbox` are documented here.

---

## v1.3.0

### New Modules

- **Database** — `JSONStore` adapter: atomic file writes, debounced flush, `get`/`set`/`has`/`delete`/`update`/`all`. `createStore()` wraps it with flush-on-exit handlers (SIGINT/SIGTERM/exit) so buffered writes aren't lost on shutdown. `namespace()` prefixes keys so multiple features can share one store without colliding.

- **Economy** — `createEconomy(store, options)` returns an `EconomyManager` for per-guild balances: `getBalance`, `setBalance`, `addBalance`, `canAfford`, `withdraw`, `deposit` (all clamp at 0, never go negative), `transfer` (atomic from the caller's perspective, rejects self-transfers and insufficient funds), `claimDaily`/`claimWeekly` (cooldown-gated payouts), and `leaderboard(guildId, limit)`. Works against any store exposing `get`/`set`, not just `JSONStore`.

- **Anti-spam** — `FrequencyTracker` flags users exceeding a messages-per-window threshold. `DuplicateTracker` flags repeated identical messages sent in quick succession. `checkMentionSpam(message, options)`, `checkCapsSpam(content, options)`, and `checkLinkSpam(content, options)` are stateless one-off checks for mention spam, shouting, and link/invite spam.

- **Interactions** — `syncCommands(commandManager, commands)` diffs incoming command data against what's currently registered and only calls `.set()` if something actually changed, avoiding needless re-registration on every restart. `createSubcommandRouter(handlers)` maps `interaction.options.getSubcommand()` straight to handler functions. `safeDefer()` and `safeRespond()` wrap reply/deferReply/editReply/followUp so you don't have to manually check `interaction.deferred`/`interaction.replied` everywhere.

- **Guild Config** — `createGuildConfig(store, defaults, options)` returns a `GuildConfigManager` for per-guild settings: `get`, `getAll` (merged with defaults), `set`/`setMany` (with an optional `validate` hook), `reset`/`resetAll`. New settings added to your defaults later don't require a migration for existing guilds.

- **Webhooks** — `WebhookCache` caches one webhook per channel and creates it (named, with an optional avatar) only if it doesn't already exist, avoiding the 15-webhooks-per-channel limit from re-creating one on every restart. `safeSendWebhook(cache, channel, payload)` sends through it and automatically recreates + retries once if the cached webhook was deleted (error code 10015).

---

## v1.2.0
### Moderation
- Added `safeRoleAdd(member, role, reason)` — safely adds a role with error handling.
- Added `safeRoleRemove(member, role, reason)` — safely removes a role with error handling.
- Added `safeDeafen(member, reason)` — server-deafens a member in a voice channel.
- Added `safeUndeafen(member, reason)` — removes server-deafen from a member.
- Added `warnUser(member, reason, moderator)` — adds an in-memory warning to a member.
- Added `getWarns(member)` — returns all warnings for a member.
- Added `clearWarns(member)` — clears all warnings for a member.

### Formatters
- Added `formatList(items, style)` — formats an array into a bullet, numbered, or inline list string.

### Builders
- Added `confirmAction(interaction, options)` — sends a confirm/cancel prompt and awaits the user's response. Auto-disables buttons on timeout.

### Button Menu
- Added `buttonMenu(interaction, options)` — interactive button menu system with per-button callbacks. Supports both classic embed mode and Components V2 container mode.

---

## v1.1.1

- Fixed npm publish conflict from v1.1.0

---

## v1.1.0

### New Modules
- **Logging** — `createLogger()` with named instances, log levels (`debug`/`info`/`warn`/`error`/`none`), ANSI colours, timestamps, and `log.time()` for async operation timing. Includes a default `logger` export for zero-setup use.
- **Builders (V1)** — Fluent helpers for classic discord.js v14 components: `buildButton`, `buildRow`, `buildConfirmRow`, `disableRow`, `buildSelectMenu`, `buildModal`, `buildCard`, `buildFieldPages`.
- **Components V2** — Full support for Discord's new display component system (March 2025): `v2Reply`, `buildTextDisplay`, `buildSeparator`, `buildThumbnail`, `buildSection`, `buildMediaGallery`, `buildFile`, `buildContainer`, and preset helpers `v2InfoCard` and `v2ProfileCard`.
- **Random** — `randomChoice`, `randomSample`, `shuffle`, `randomInt`, `chance`.
- **Retry** — `retry()` with exponential back-off, jitter, `shouldRetry` and `onRetry` hooks. Includes `sleep()`.
- **Sanitize** — `sanitizeInput`, `escapeMarkdown`, `stripMarkdown`, `stripAnsi`, `maskSecret`, `normalizeWhitespace`.

### Formatters
- Added `pluralize(count, word)` — returns correctly pluralized string.
- Added `getTag(user)` — returns display tag handling the new Discord username system.
- Added `stripMarkdown(str)` — strips all markdown formatting from a string.

### Embeds
- Added `randomColor()` — returns a random hex integer for use as an embed color.

### Moderation
- Added `safeUnban(guild, userId, reason)` — safe unban with error handling.

### Validators
- Added `isValidDuration(str)` — validates duration strings like `10m`, `2h`, `7d`.
- Added `isValidRole(guild, roleId)` — checks if a role exists in a guild.
- Added `clamp(value, min, max)` — clamps a number within a range.

### Time
- Added `msToSeconds(ms)` — converts milliseconds to seconds.
- Added `daysUntil(date)` — returns the number of days from now until a given date.

### Errors
- Added `RateLimitError(retryAfter)` — thrown when a rate limit is hit.
- Added `NotInGuildError()` — thrown when a command is used outside a guild.

### TypeScript
- Added `src/index.d.ts` — full type definitions for all modules (existing + new).

---

## v1.0.3

- Internal fixes and improvements.

---

## v1.0.2

- Added `CooldownManager` and custom error classes.
- Added time utilities: `timeAgo`, `accountAge`, `memberAge`, `shortDate`, `fullDate`, `addDuration`, `toUnix`.

---

## v1.0.1

- Added pagination: `paginate`, `chunkArray`.
- Added validators and permission helpers.

---

## v1.0.0

- Initial release.
- Moderation helpers: `canModerate`, `safeBan`, `safeKick`, `safeTimeout`, `dmUser`, `parseDuration`, `formatDuration`.
- Embed builders: `successEmbed`, `errorEmbed`, `warnEmbed`, `infoEmbed`, `loadingEmbed`, `customEmbed`.
- Formatters: `truncate`, `titleCase`, `formatNumber`, `formatBytes`, `discordTimestamp`, `codeBlock`, `inlineCode`, `mention`, `channelMention`, `roleMention`.

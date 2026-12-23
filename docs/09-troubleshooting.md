# Troubleshooting

Start here: `/openltm:health` checks versions, runtime, DB connectivity, hook registration, and decay in one pass. For first-time setup problems, `/openltm:onboard` runs the doctor wizard. Most issues below are covered by one of those two.

---

## "Update now" shows no new version

The marketplace reads the version from `.claude-plugin/plugin.json`, **not** from `package.json` or GitHub releases. If you bumped one file but not the other, the update never surfaces.

**Fix:** every release must bump all of `package.json`, `.claude-plugin/plugin.json`, and both version fields in `.claude-plugin/marketplace.json`. See [Contributing](../CONTRIBUTING.md).

---

## Context isn't injected at session start

Symptoms: a new session opens with no memory block above your first message.

1. Run `/openltm:health` — confirm hook registration is green.
2. Confirm Bun is on `PATH` (`which bun`). The hooks run on Bun; if it's missing they fail silently.
3. Confirm the project is seeded: `/openltm:project init`. With no goal and no memories, there is nothing to inject.
4. Confirm the database exists at `~/.claude/plugins/data/openltm-OpenLtm/openltm.db` (`openltm-inline` with `--plugin-dir`); `scripts/mcp-probe.ts` prints the exact path.

---

## MCP tools are unavailable

The MCP tools are exposed as `mcp__plugin_openltm_memory__<tool>` (e.g. `recall`, `learn`). If they don't appear:

1. Restart the agent — the MCP server connects at startup.
2. Run `/openltm:health` to confirm the server is registered.
3. If `claude mcp list` (or `/mcp`) shows `plugin:openltm:memory` as failed, run the probe from the project you open in Claude Code:

   ```bash
   bun <plugin root>/scripts/mcp-probe.ts   # installed plugin: ~/.claude/plugins/cache/OpenLtm/openltm/<version>
   ```

   It starts the server the way Claude Code does and prints a `FAIL` line for each cause it can see: no `bun` on the PATH, `mcp.enabled: false` in the LTM config, a handshake slower than Claude Code's 30s, or a startup error in the server's stderr. It also prints the tail of Claude Code's own log for the server. Pass `--plugin-data <dir>` if it can't pick the data dir.
4. In Claude Code specifically, MCP servers are wired by the plugin manifest; a stale install can leave the old `ltm` server key behind. Reinstall the plugin if the prefix still reads `mcp__plugin_ltm_memory__`.

---

## "Cannot find module '@rohirik/openltm-core'" / "The packages it lists were not installed"

Claude Code installs a plugin's packages only when its `bun.lock` lists the plugin as its only workspace. OpenLTM is a monorepo, so `claude plugin list` notes *"The packages it lists were not installed, because its bun.lock does not list the plugin as its only workspace"*, and in 2.17.0 the hooks and the MCP server then failed with `Cannot find module '@rohirik/openltm-core'`.

Since 2.17.1 the plugin installs them itself on first use: the first hook or MCP server start runs `bun install --frozen-lockfile` in the plugin directory (a few seconds), logging to `~/.claude/plugins/data/openltm-OpenLtm/deps-install.log`. SessionStart and the MCP server wait for it; other hooks skip their run until it finishes. If it keeps failing, read that log, or run the install yourself:

```bash
cd ~/.claude/plugins/cache/OpenLtm/openltm/<version> && bun install --frozen-lockfile
```

The note in `claude plugin list` goes away once `node_modules` exists.

---

## Can't write memories from a plain shell (OpenCode CLI, scripts, cron)

Symptoms: `/openltm:memory learn ...` at a bash prompt errors with `No such file or directory`; `ltm` is `command not found`; the `ltm_learn`/`ltm_recall` tools don't exist.

Slash commands and plugin tools are **TUI-only** — they live inside the Claude Code / OpenCode agent chat, not in your shell. From a plain shell use the CLI instead:

```bash
bunx @rohirik/openltm-core memory learn --text "..." --category gotcha --json
bunx @rohirik/openltm-core memory recall --query "..." --json
bunx @rohirik/openltm-core memory --help
```

Or run the full MCP server for any MCP-capable host: `bunx @rohirik/openltm-core mcp-serve`.

Both use the Claude Code plugin's database when it has one (`~/.claude/plugins/data/openltm-OpenLtm/openltm.db`), unless `LTM_DB_PATH` names another — see [Configuration → DB path](04-configuration.md#db-path).

If the `ltm_*` tools are missing **inside** the OpenCode TUI:

1. Check the plugin is registered: `jq '.plugin' ~/.config/opencode/opencode.json` should list `@rohirik/opencode-ltm`.
2. If missing, rerun the installer: `bunx @rohirik/openltm-core --opencode`.
3. Restart OpenCode — plugins load at startup.
4. Point both surfaces at the same DB with `LTM_DB_PATH` if your agents and CLI must share memories across machines/paths.

---

## Recall only finds exact words

Search by meaning needs an embedding server; without one, recall quietly runs on full-text search only. Run `/openltm:doctor` and read the **Embeddings (semantic recall)** section: it says whether the server answers, and how many memories have a vector. Setup and fixes: [Local embeddings](15-local-embeddings.md).

## "Database is locked"

SQLite allows one writer at a time. A lock usually means a previous process didn't release the WAL.

1. Close other agent sessions touching the same database.
2. Check for an orphaned graph server: `/openltm:server status`, then `/openltm:server stop`.
3. Background processes can hold the lock invisibly. If you launched one, kill it before retrying.

---

## Schema drift / migration errors

```
/openltm:admin migrate status     # see current schema version and pending migrations
/openltm:admin migrate up         # apply pending migrations
/openltm:admin migrate --legacy   # detect and migrate a legacy ~/.claude/memory database
```

### "fail closed: checksum mismatch for applied version N"

The migration runner records a sha256 of each migration file it applies and refuses to start if a recorded file has since changed. Earlier texts of migrations that shipped and were later edited without changing the schema (009, 015, 017, 023, 027) are recognized and re-recorded automatically. For any other mismatch, for example a database migrated by a pre-release build, `/openltm:doctor` names the versions, and

```
/openltm:admin migrate --accept-checksums
```

backs the database up, then re-records those checksums. No migration SQL runs and no memories change. Outside Claude Code: `LTM_DB_PATH=<path to openltm.db> bun packages/openltm-core/src/migrations.ts --accept-checksums`.

`/openltm:admin migrate reset` drops and recreates the schema. It is **destructive** and requires explicit confirmation — only use it on a database you are willing to lose.

---

### "this database was upgraded by a newer OpenLTM"

Two agents share one database and one of them has an older OpenLTM. Update the older one. Nothing is wrong with the database, and restoring a backup is not needed.

---

## The database is damaged ("file is not a database", "disk image is malformed")

SessionStart and `ltm doctor` say so and print the command. Close every agent and the graph server, then in a terminal:

```
LTM_DB_PATH=<path to openltm.db> bunx @rohirik/openltm-core backup list
LTM_DB_PATH=<path to openltm.db> bunx @rohirik/openltm-core backup restore latest
```

The damaged file is kept next to the restored one as `*.before-restore-*`. Memories saved after the backup was taken are not in it.

---

## A hook error appears in the UI but everything works

Claude Code labels `additionalContext` injections from `PreToolUse` hooks as errors in its display line even when the hook exits 0 with valid output. If the hook produced the expected result, this message is cosmetic — ignore it.

---

## The graph visualizer won't open

The graph server runs on port **7332**.

1. `/openltm:server start`, then open the printed URL.
2. If the port is taken, stop the stale instance: `/openltm:server stop`.

---

## The graph API returns 403 or 415, or is unreachable from another machine

The API server (port **7331**) has no authentication, so it is **local-only by design**:

- It binds to `127.0.0.1`. It is not reachable from your LAN.
- It answers only when the `Host` header is `localhost`, `127.0.0.1` or `[::1]`. Any other host (including a LAN IP or a custom hostname) gets **403**. This blocks DNS-rebinding attacks.
- Browser requests from any origin other than `http://localhost:*`, `http://127.0.0.1:*` or `http://[::1]:*` get **403**. Open the UI at `http://localhost:7332`, not at a LAN IP or hostname.
- `POST`/`PUT`/`PATCH`/`DELETE` requests that carry a body must send `Content-Type: application/json`, or they get **415**. Plain `curl http://localhost:7331/api/...` GETs and body-less `curl -X POST` calls still work.
- Provider API keys are shown masked (`••••` plus the last 4 characters) in `GET /api/settings` and `GET /api/config`. Sending the masked value back leaves the stored key unchanged. To replace a key, type the new one.
- `POST /api/reveal` only opens paths inside the database directory.

To bind another address (for example `0.0.0.0` inside a container whose port is published only to the host's loopback), set `LTM_SERVER_HOST`:

```
LTM_SERVER_HOST=0.0.0.0 bun src/graph-server.ts
```

The server prints a **WARNING** to stderr whenever it binds a non-loopback address. Anyone who can reach that address can read, delete and merge every memory and change your settings. The Host and Origin checks still apply, but they stop browsers, not other clients. Never expose this on a shared or untrusted network.

---

## sqlite-vec or Honker won't load

The plugin degrades gracefully — the absence of either extension is not an error. But if you expected them to be active:

1. **No system extension-enabled libsqlite3.** Run `bun -e "const { Database } = require('bun:sqlite'); new Database(':memory:').loadExtension('/nonexistent')" 2>&1 | grep -q 'does not support' && echo "Bun bundled sqlite — extensions need system lib"`. If this prints, install a Homebrew sqlite on macOS: `brew install sqlite`. The plugin searches `/opt/homebrew/opt/sqlite/lib/libsqlite3.dylib` (Apple Silicon) and `/usr/local/opt/sqlite/lib/libsqlite3.dylib` (Intel).
2. **No Honker binary for this platform.** Honker is currently vendored for darwin-arm64 only. Other platforms fall back to inline embedding, file-watch polling, and in-process janitor — no action needed.
3. **`LTM_DISABLE_VEC` or `LTM_DISABLE_HONKER` is set.** Unset the env var or remove `=1`/`=true` from your shell profile.
4. **`LTM_SQLITE_LIB` points to the wrong path.** Set it to the absolute path of a system libsqlite3 that supports extension loading: `export LTM_SQLITE_LIB=/opt/homebrew/opt/sqlite/lib/libsqlite3.dylib`.

Verification: capabilities are resolved once at process start. To check what is available, confirm the system library exists — `ls /opt/homebrew/opt/sqlite/lib/libsqlite3.dylib` (macOS) — and that a honker binary is vendored for your platform under `packages/openltm-core/vendor/honker/<platform>/`. There is no dedicated status command yet.

## Secrets may have been captured

If you suspect a memory captured an API key or token:

```
/openltm:admin scan --dry-run     # preview what would be redacted — safe
/openltm:admin scan               # redact in place
```

Then rotate the exposed credential. `scan` redacts API keys, tokens, and passwords.

---

## See also

- [Installation](01-installation.md) — clean-install paths
- [Configuration](04-configuration.md) — what each setting does
- [Commands](05-commands.md) — full command + flag reference
- [How It Works](02-how-it-works.md) — what the hooks actually do

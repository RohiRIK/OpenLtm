# Configuration

Configure via the LTM `config.json` — on a marketplace install
`$CLAUDE_PLUGIN_DATA/config.json`. An existing legacy `~/.claude/config.json` is
still read (and written in place) when the new file does not exist. See
[File locations](#file-locations).

## LTM options

```json
{
  "ltm": {
    "dbPath": "$CLAUDE_PLUGIN_DATA/openltm.db",
    "decayEnabled": true,
    "injectTopN": 15,
    "autoRelate": true,
    "graphReasoning": false,
    "evaluateSessionLlm": false,
    "semanticFallback": true
  }
}
```

| Key | Default | Description |
|-----|---------|-------------|
| `dbPath` | auto-resolved | Override db location (prefer `LTM_DB_PATH` env var) |
| `decayEnabled` | `true` | Enable memory relevance decay over time |
| `injectTopN` | `15` | Max memories in the SessionStart **compact index** (id + title/snippet). Full body via MCP `get`. Also default `maxMemories` for adapter prefill. |
| `autoRelate` | `true` | Automatically link related memories |
| `graphReasoning` | `false` | Enable graph-based reasoning during recall |
| `evaluateSessionLlm` | `false` | Use LLM to evaluate sessions (costs tokens) |
| `semanticFallback` | `true` | Run embedding search alongside full-text search and fuse the rankings (RRF). `false` = full-text only |
| `autoRecall` | `true` | SessionStart recall directive and per-prompt recall. `false` turns both off |
| `promptRecall` | `true` | `UserPromptSubmit` adds memories relevant to each prompt (full-text only, ~50ms) |
| `promptRecallLimit` | `5` | Max memories added per prompt (1–20) |
| `crossProcessSync` | `false` | Enable cross-agent memory notify via Honker pub-sub (opt-in; requires Honker extension loaded) |
| `gitInvalidateEnabled` | `true` | Flag memories stale when a commit touches their anchored files — from the `PostToolUse` hook when Claude commits, and from git-learn. Set `false` to turn off code-anchored invalidation. |


## Environment variables

The main variables at a glance. Sections below give details and defaults.

| Variable | Purpose |
|---|---|
| `LTM_DB_PATH` | Where the SQLite file lives. Overrides the default location. |
| `LTM_DB_SHARED` | `1` keeps the file permissions of a database that several OS users share on purpose. By default OpenLTM makes the database, its backups and its own files readable by you only. |
| `LTM_EMBED_PROVIDER` | Embedding provider. Unset probes local llama.cpp (`llamacpp`); falls back to FTS if the server is down. `ollama` / `disabled` and the cloud providers (`openai`, `gemini`) opt in or out. |
| `LTM_LLM_PROVIDER` | Provider for every LLM call: janitor dedup verdicts, relation classification, session-end and git extraction. Overrides the setting saved in the dashboard. Unset → `ollama` (local). Cloud providers (`anthropic`, `openai`, `gemini`, `cohere`, `openrouter`) are opt-in. |
| `LTM_JANITOR_INTERVAL_MINUTES` | Minimum minutes between `janitor run --if-due` passes (hook, timers, daemon). Default 360. |
| `LTM_JANITOR_ON_SESSION_END` | `0` disables the janitor-on-`SessionEnd` hook. |
| `LTM_DISABLE_VEC` | Turn off the sqlite-vec loader; falls back to JS-cosine. |
| `LTM_DISABLE_HONKER` | Turn off the Honker loader. |
| `LTM_SQLITE_LIB` | Explicit path to a SQLite library. Loads native code. |
| `LTM_HONKER_EXT` | Explicit path to the Honker extension. Loads native code. |
| `LTM_CHANNEL` | Honker pub-sub channel. |
| `LTM_BACKUP_RETENTION` | How many database backups to keep. Default 5. The janitor takes one a day; `0` turns the daily ones off. |
| `LTM_MASK_PII` | Personal-data masking: `providers` (default, mask text sent to LLM / embedding providers), `all` (also what the agent sees), `off`. |
| `LTM_CAPSULE_PASSPHRASE` | Passphrase for `ltm export --encrypt` / `ltm import` of an encrypted capsule. |

## Embeddings

Default is local llama.cpp. OpenLTM does not download a model. Start a server, then leave `LTM_EMBED_PROVIDER` unset ([step-by-step setup](15-local-embeddings.md), including running it as a service; `/openltm:doctor` checks it):

```bash
llama-server -m bge-m3.gguf --embeddings --pooling mean --port 8080
```

Resolution order:

1. `LTM_EMBED_PROVIDER` if set (`llamacpp`, `ollama`, `disabled`, or a cloud provider: `openai`, `gemini`)
2. `embeddings.provider` in config.json
3. Otherwise `llamacpp`. `available()` probes `LTM_LLAMA_CPP_URL` (default `http://127.0.0.1:8080`) once per process. A miss keeps recall on FTS5 and never falls back to a cloud provider.

| Env var | Default | Description |
|---------|---------|-------------|
| `LTM_EMBED_PROVIDER` | (unset → llamacpp) | Pin the embedding provider. Cloud providers need their API key. |
| `LTM_LLAMA_CPP_URL` | `http://127.0.0.1:8080` | llama-server base URL (`/health`, `/v1/embeddings`) |
| `LTM_EMBED_MODEL` | `bge-m3` | Model name sent to llama-server. bge-m3 is 1024-d. |

Stored vectors are stamped with `model` and `dim`. A switch does not mix spaces: recall ignores other stamps, and backfill re-embeds mismatched rows.

```json
{
  "embeddings": {
    "provider": "llamacpp",
    "baseUrl": "http://127.0.0.1:8080",
    "model": "bge-m3",
    "confidenceThreshold": 0.6
  }
}
```

## Janitor

| Env var | Default | Description |
|---------|---------|-------------|
| `LTM_JANITOR_INTERVAL_MINUTES` | `360` | Minimum minutes between `ltm janitor run --if-due` passes (SessionEnd hook, timers, daemon). Falls back to the `ltm.janitor.intervalMinutes` setting when that is > 0. |
| `LTM_JANITOR_ON_SESSION_END` | (on) | `0` / `false` / `off` stops the `SessionEnd` hook from spawning the janitor |

Standalone runs, hooks, and systemd/launchd units are covered in [Janitor](13-janitor.md).

## SQLite extension env vars

Control the optional SQLite extension capability layer without touching config files:

| Env var | Default | Description |
|---------|---------|-------------|
| `LTM_DISABLE_VEC` | (unset) | Set to `1` or `true` to force-disable sqlite-vec vector recall |
| `LTM_DISABLE_HONKER` | (unset) | Set to `1` or `true` to force-disable Honker (queue/cron/pub-sub) |
| `LTM_HONKER_EXT` | (auto) | Absolute path to a `libhonker_ext.{dylib,so}` binary — overrides automatic per-platform resolution |
| `LTM_SQLITE_LIB` | (auto) | Absolute path to a system extension-enabled `libsqlite3.{dylib,so}` — overrides automatic Homebrew/Linux detection |

All four env vars are read at process start. The extension layer degrades gracefully — no binary or library means the capability stays `false` and the plugin runs on Bun's built-in SQLite (FTS5, JS-cosine).

## DB path

Resolved in this order:

1. **`LTM_DB_PATH` env var** — set in your shell profile for a permanent override
2. **`CLAUDE_PLUGIN_DATA`** — set automatically by Claude Code for the plugin; the DB is `$CLAUDE_PLUGIN_DATA/openltm.db`
3. **No host-supplied path** (the `ltm` CLI, OpenCode, OpenClaw, a standalone `mcp-serve`):
   - a database that already exists at the package default (`data/openltm.db` next to the core package, or in a dev checkout) stays in use;
   - otherwise the Claude Code plugin's database is shared, if it exists: `~/.claude/plugins/data/openltm-OpenLtm/openltm.db`, following `CLAUDE_CONFIG_DIR`;
   - otherwise the package default is created.

The hooks and the MCP server resolve it the same way, so an `LTM_DB_PATH` you export applies to both (before 2.17 the plugin's MCP server ignored it and used `$CLAUDE_PLUGIN_DATA/openltm.db`).

```bash
# Shell override example
export LTM_DB_PATH=/custom/path/openltm.db
```

A leading `~/` is expanded, so `"env": { "LTM_DB_PATH": "~/…" }` in `~/.claude/settings.json` works too (Claude Code doesn't pass those values through a shell). To share one memory with the Hermes plugin, point `LTM_DB_PATH` at its database: see [Hermes Integration → Sharing one memory with Claude Code](10-hermes-plugin.md#sharing-one-memory-with-claude-code-2171).

## File locations

OpenLTM keeps its own files in a **data dir**, resolved as:

1. `LTM_DATA_DIR` env var
2. `CLAUDE_PLUGIN_DATA` (set by the plugin system, e.g. `~/.claude/plugins/data/openltm-OpenLtm`, or `openltm-inline` with `--plugin-dir`)
3. the directory that holds the database

| File | Location |
|------|----------|
| Project registry (`cwd → name`) | `<dataDir>/projects/registry.json` |
| Per-project context markdown | `<dataDir>/projects/<name>/context-*.md` |
| Config | `LTM_CONFIG_PATH` → `<dataDir>/config.json` if it exists → `~/.claude/config.json` if it exists → `<dataDir>/config.json` |

| Env var | Description |
|---------|-------------|
| `LTM_DATA_DIR` | Override the data dir (registry, context markdown, default config location) |
| `LTM_CONFIG_PATH` | Use exactly this config file (read and write) |

`~/.claude/projects/` belongs to Claude Code (its session transcripts). OpenLTM
no longer writes there. **Migration is automatic and non-destructive:** on first
access, a legacy `~/.claude/projects/registry.json` is copied to the new registry
(only if the new one does not exist yet), and a project's legacy
`~/.claude/projects/<name>/context-*.md` files are copied when its new context
dir has none. Legacy files are never modified or deleted, and registry entries
still written to the legacy file are merged in at read time (the new file wins).

## Project identity

Every host — Claude Code hooks, Pi, OpenCode, OpenClaw, the bunx hook CLI —
maps a working directory to a project name with the same resolver, so a repo
shares one memory scope across agents:

1. Exact match in the registry
2. Longest registered parent path
3. Git repository root name, normalized (`My_Repo` → `my-repo`; linked worktrees use the main repo's name)
4. Working directory name, normalized

**Continuity:** names used before this resolver existed are kept while they are
the only ones with data. If the database has memories or context items under the
old name (Claude Code: the full-path slug such as `-home-me-my-repo`; Pi /
OpenCode / OpenClaw: the raw folder name such as `My_Repo`) and none under the
new name, the old name stays. Claude Code also registers it so it stays stable.
To adopt the new name, register the path explicitly with `/openltm:project`.

## Server options

```json
{
  "server": {
    "apiPort": 7331,
    "uiPort": 7332
  }
}
```

The graph API runs on `apiPort`, the Next.js UI on `uiPort`. Both bind `127.0.0.1`; the API has no authentication. `LTM_SERVER_HOST` binds another address and prints a warning — see [Troubleshooting](09-troubleshooting.md#the-graph-api-returns-403-or-415-or-is-unreachable-from-another-machine) before using it.

## Sync (experimental)

```json
{
  "sync": {
    "enabled": false,
    "provider": "s3"
  }
}
```

Providers: `s3` | `r2` | `null`

## Per-project settings (optional)

Create `.claude/ltm.local.md` in your project for per-project LTM overrides:

```markdown
---
enabled: true
injectTopN: 10
autoRecall: false
---

# Project-specific notes

This project uses stricter memory injection.
```

**Fields:**
- `enabled` — Enable/disable LTM for this project (default: true)
- `injectTopN` — Override max memories injected at SessionStart / prefill
- `autoRecall` — Override auto-recall at session start

**Note:** Changes require restarting Claude Code.

## Personal data masking (2.23.0)

Secrets are scrubbed on every write. Personal data (emails, phone numbers, Luhn-valid card numbers, US SSNs, IPv4 addresses other than loopback) is stored as written, because it is often the point of the memory, but it is replaced with placeholders (`[EMAIL]`, `[PHONE]`, `[CREDIT_CARD]`, `[SSN]`, `[IP_ADDRESS]`) on the way to third-party models: the categoriser, session-end extraction, relation classification, the janitor's LLM and embedding providers. A janitor merge whose text contains a placeholder the originals did not is dropped.

| Setting | Values | Default |
|---------|--------|---------|
| `LTM_MASK_PII` env, else `ltm.maskPii` in config.json | `providers` (mask provider-bound text), `all` (also mask what the agent sees through MCP and hooks), `off` | `providers` |

Hermes reads the same `LTM_MASK_PII` variable. Patterns are English/US-centric, like the rest of the store.


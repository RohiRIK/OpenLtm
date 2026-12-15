<div align="center">

<img src="assets/openltm-memory-ticket.svg" alt="OpenLTM example: one decision saved in Claude Code and recalled in OpenCode from the same local SQLite file" width="820" />

# OpenLTM: long-term memory for AI coding agents

**Give your coding agent a memory it can carry into the next session.**
OpenLTM saves project decisions, conventions and gotchas in a local SQLite file. Recall them by keyword without a model, or add embeddings for search by meaning.

[![Version](https://img.shields.io/badge/version-2.24.21-blue?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)
[![npm](https://img.shields.io/npm/v/@rohirik/openltm-core?style=flat-square&logo=npm&label=npm)](https://www.npmjs.com/package/@rohirik/openltm-core)
[![MCP](https://img.shields.io/badge/MCP-server-8B5CF6?style=flat-square)](https://modelcontextprotocol.io)
[![Database](https://img.shields.io/badge/database-SQLite-003B57?style=flat-square&logo=sqlite)](https://sqlite.org)
[![Runtime](https://img.shields.io/badge/runtime-Bun-f472b6?style=flat-square&logo=bun)](https://bun.sh)
[![RohiRIK/OpenLTM MCP server](https://glama.ai/mcp/servers/RohiRIK/OpenLTM/badges/score.svg)](https://glama.ai/mcp/servers/RohiRIK/OpenLTM)

[Quick start](#quick-start) · [Features](#features) · [Supported agents](#supported-agents) · [Docs](docs/README.md) · [Changelog](CHANGELOG.md)

</div>

---

## Why OpenLTM

You told one agent why a service uses a read-only token. In the next session, another agent can recall that decision instead of asking you to explain it again. OpenLTM stores the decision locally and can use a file reference to flag it for review when the code changes.

- **Learn:** save a decision, convention or gotcha worth keeping.
- **Recall:** retrieve relevant memories through MCP or the CLI. Full-text search works without an embedding provider.
- **Review:** use the Graph explorer to inspect memories, relationships and proposed updates.

Agents can share the same database when they point at the same SQLite file. Hook behavior varies by host; see [Installation](docs/01-installation.md) and [Security and privacy](docs/17-security.md).

## Quick start

**Try it from the terminal** with Bun. This example uses a fresh database so it won't touch an existing OpenLTM store:

```bash
(
DEMO="$(mktemp -d)"
export LTM_DB_PATH="$DEMO/openltm.db" LTM_DATA_DIR="$DEMO"
export LTM_CONFIG_PATH="$DEMO/config.json" LTM_EMBED_PROVIDER=disabled
printf '{}\n' > "$LTM_CONFIG_PATH"
bunx @rohirik/openltm-core memory learn --text "Nightly inventory uses the blue manifest" --project demo
bunx @rohirik/openltm-core memory recall --query "blue manifest" --project demo
)
```

**Claude Code** (2.1.275 or later):

```bash
claude plugin marketplace add RohiRIK/OpenLtm
claude plugin install openltm@OpenLtm
```

Restart Claude Code. The hooks wire themselves and the database is created on first run. Then, in a session:

```
/openltm:memory recall auth       what do we know about auth here?
/openltm:memory learn <insight>   save something worth keeping
/openltm:health                   memory health and decay summary
```

**Turn on search by meaning** (optional; without it recall uses full-text search only):

```bash
llama-server -m bge-m3.gguf --embeddings --pooling mean --port 8080
```

Run `/openltm:doctor` to confirm semantic recall is on. Five-minute guide: [Local embeddings](docs/15-local-embeddings.md).

Other agents, `bunx` and git-clone installs: [Installation](docs/01-installation.md).

## Supported agents

| Agent | Install |
|---|---|
| Claude Code | Add the marketplace, then run `claude plugin install openltm@OpenLtm` (see above). |
| OpenCode | `bunx @rohirik/openltm-core --opencode` |
| Pi | `bunx @rohirik/openltm-core --pi` |
| OpenClaw | `openclaw plugins install clawhub:@rohirik/openclaw-ltm --accept-capabilities` |
| Hermes | `hermes plugins install openltm` ([guide](docs/10-hermes-plugin.md)) |
| Any MCP host | `bunx @rohirik/openltm-core mcp-serve` |
| Shell, cron, CI | `bunx @rohirik/openltm-core memory recall --query "docker rate limit" --json` |

Where each package is published (npm, ClawHub, Pi catalog, Hermes catalog): [Distribution](docs/11-publishing.md).

## Features

| | |
|---|---|
| **Hybrid recall** | Full-text and vector search, filtered by project, status and privacy. |
| **Context injection** | Each session starts with the project's goal, decisions, gotchas and top memories; each prompt gets up to 5 relevant memories. |
| **Time-aware recall** | `occurred_at` on learn, `as_of` point-in-time queries, recency intent and an adaptive cutoff for weak hits. |
| **Supersede** | A new memory can update, extend or retract an old one; an agent can't overwrite what the owner said. |
| **Code-anchored staleness** | A commit flags the memories tied to the files it touched. |
| **Decay and janitor** | Memories fade by importance and confidence; the janitor archives, promotes and suggests duplicates (never auto-merges). [Janitor](docs/13-janitor.md) |
| **Collections** | Typed records the agent defines (hosts, releases, endpoints) next to prose memories. [Collections](docs/16-collections.md) |
| **Hive mode** | Opt-in shared memory between agents with per-agent `read`/`write` grants, closed by default. [Hive mode](docs/18-hive-mode.md) |
| **Privacy controls** | The database is local. Optional cloud providers change what leaves your machine. [Security and privacy](docs/17-security.md) explains the controls and their limits. |
| **Integrity and portability** | `ltm doctor` checks and repairs the database; `ltm export` / `import` move a project as one checksummed, optionally encrypted capsule. |
| **Graph explorer** | A browser view of memories and their relations, with janitor controls. |

The full capability map, with source locations: [How it works](docs/02-how-it-works.md#capability-map).

## How it works

```
 session start ──▶ inject goal, decisions, gotchas, top memories
 each prompt   ──▶ recall up to 5 relevant memories
 agent tools   ──▶ recall / learn / forget / context (MCP)
 session end   ──▶ extract new memories, run janitor (at most every 6h)
                         │
                         ▼
               openltm.db  (SQLite + FTS5 + sqlite-vec)
```

Read [How it works](docs/02-how-it-works.md) for the tour and [Architecture](docs/03-architecture.md) for the deep dive.

## Documentation

| I want to… | Read |
|---|---|
| Get running in five minutes | [Quickstart](docs/00-quickstart.md) |
| Install on any agent | [Installation](docs/01-installation.md) |
| Configure embeddings, decay, env vars | [Configuration](docs/04-configuration.md) |
| Use the commands, CLI and MCP tools | [Commands](docs/05-commands.md) · [MCP tools](docs/08-mcp-tools.md) |
| Understand hooks and skills | [Hooks](docs/06-hooks.md) · [Skills](docs/07-skills.md) |
| Know what leaves the machine | [Security and privacy](docs/17-security.md) |
| Compare with Mem0, Letta, Zep and others | [Comparison](docs/12-comparison.md) |
| Fix a problem | [Troubleshooting](docs/09-troubleshooting.md) |
| Contribute or release | [Contributing](CONTRIBUTING.md) · [Publishing](docs/11-publishing.md) |

## License

MIT, by [RohiRIK](https://github.com/RohiRIK). Contributions welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

<div align="center">

*Built for agents that forget, and shouldn't.*

</div>

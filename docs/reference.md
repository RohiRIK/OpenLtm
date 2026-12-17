# OpenLTM reference

The details that used to live in the top-level README: the full feature list, the in-session commands, search by meaning, a terminal walkthrough and a map of the docs.

## Contents

- [Why OpenLTM](#why-openltm)
- [Try it from the terminal](#try-it-from-the-terminal)
- [Claude Code commands](#claude-code-commands)
- [Search by meaning](#search-by-meaning)
- [Supported agents](#supported-agents)
- [Features](#features)
- [How it works](#how-it-works)
- [Documentation map](#documentation-map)

## Why OpenLTM

You told one agent why a service uses a read-only token. In the next session, another agent can recall that decision instead of asking you to explain it again. OpenLTM stores the decision locally and can use a file reference to flag it for review when the code changes.

- **Learn:** save a decision, convention or gotcha worth keeping.
- **Recall:** retrieve relevant memories through MCP or the CLI. Full-text search works without an embedding provider.
- **Review:** use the Graph explorer to inspect memories, relationships and proposed updates.

Agents can share the same database when they point at the same SQLite file. Hook behavior varies by host; see [Installation](01-installation.md) and [Security and privacy](17-security.md).

## Try it from the terminal

With Bun, against a fresh database so it won't touch an existing OpenLTM store:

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

The README demo GIF is recorded from [`assets/demo.tape`](../assets/demo.tape) the same way (`vhs assets/demo.tape`).

## Claude Code commands

After `claude plugin install openltm@OpenLtm` and a restart, in a session:

```
/openltm:memory recall auth       what do we know about auth here?
/openltm:memory learn <insight>   save something worth keeping
/openltm:health                   memory health and decay summary
```

All commands: [Commands](05-commands.md).

## Search by meaning

Optional. Without it, recall uses full-text search only:

```bash
llama-server -m bge-m3.gguf --embeddings --pooling mean --port 8080
```

Run `/openltm:doctor` to confirm semantic recall is on. Five-minute guide: [Local embeddings](15-local-embeddings.md).

## Supported agents

| Agent | Install |
|---|---|
| Claude Code | `claude plugin marketplace add RohiRIK/OpenLtm`, then `claude plugin install openltm@OpenLtm` |
| OpenCode | `bunx @rohirik/openltm-core --opencode` |
| Pi | `bunx @rohirik/openltm-core --pi` |
| OpenClaw | `openclaw plugins install clawhub:@rohirik/openclaw-ltm --accept-capabilities` |
| Hermes | `hermes plugins install openltm` ([guide](10-hermes-plugin.md)) |
| Any MCP host | `bunx @rohirik/openltm-core mcp-serve` |
| Shell, cron, CI | `bunx @rohirik/openltm-core memory recall --query "docker rate limit" --json` |

Where each package is published (npm, ClawHub, Pi catalog, Hermes catalog): [Distribution](11-publishing.md).

## Features

| | |
|---|---|
| **Hybrid recall** | Full-text and vector search, filtered by project, status and privacy. |
| **Context injection** | Each session starts with project context and a compact index of memories; each prompt gets up to 5 relevant memories (`ltm.promptRecallLimit`). |
| **Time-aware recall** | `occurred_at` on learn, `as_of` point-in-time queries, recency intent and an adaptive cutoff for weak hits. |
| **Supersede** | A new memory can update, extend or retract an old one; an agent can't overwrite what the owner said. |
| **Code-anchored staleness** | A commit flags the memories tied to the files it touched. |
| **Decay and janitor** | Memories fade by importance and confidence; the janitor archives, promotes and suggests duplicates (never auto-merges). [Janitor](13-janitor.md) |
| **Collections** | Typed records the agent defines (hosts, releases, endpoints) next to prose memories. [Collections](16-collections.md) |
| **Hive mode** | Opt-in shared memory between agents with per-agent `read`/`write` grants, closed by default. [Hive mode](18-hive-mode.md) |
| **Privacy controls** | The database is local. Optional cloud providers change what leaves your machine. [Security and privacy](17-security.md) explains the controls and their limits. |
| **Integrity and portability** | `ltm doctor` checks and repairs the database; `ltm export` / `import` move a project as one checksummed, optionally encrypted capsule. |
| **Graph explorer** | A browser view of memories and their relations, with janitor controls. |

The full capability map, with source locations: [How it works](02-how-it-works.md#capability-map).

## How it works

```
 session start ──▶ inject project context and a compact memory index
 each prompt   ──▶ recall up to 5 relevant memories
 agent tools   ──▶ recall / learn / forget / context (MCP)
 session end   ──▶ write a session summary, run janitor (at most every 6h);
                   LLM memory proposals only with ltm.evaluateSessionLlm on
                         │
                         ▼
               openltm.db  (SQLite + FTS5 + sqlite-vec)
```

### README diagram

The "How it works" diagram in the top-level [README](../README.md#how-it-works) is shown as pre-rendered images, [`assets/how-it-works-light.svg`](../assets/how-it-works-light.svg) and [`assets/how-it-works-dark.svg`](../assets/how-it-works-dark.svg), because the GitHub mobile app shows Mermaid blocks as raw code. The source is kept here. After editing it, render both images again (light uses the `default` theme, dark uses `dark`), with SVG text labels instead of HTML labels:

```bash
npx @mermaid-js/mermaid-cli -i diagram.mmd -o assets/how-it-works-light.svg -t default -b transparent -c mermaid-svg.json
npx @mermaid-js/mermaid-cli -i diagram.mmd -o assets/how-it-works-dark.svg -t dark -b transparent -c mermaid-svg.json
```

where `diagram.mmd` is the block below and `mermaid-svg.json` is `{"htmlLabels": false, "flowchart": {"htmlLabels": false}}`. Then add `xml:space="preserve"` to the root `<svg>` element so spaces between words survive every SVG renderer.

```mermaid
flowchart LR
    subgraph W["Writes"]
        direction TB
        T1[Agent tools: learn]
        J[Janitor at session end]
    end
    T1 --> M
    J -.->|at most every 6h| M
    M[(openltm.db<br/>local SQLite)]
    M -->|project context<br/>+ memory index| R1[Session starts]
    M -->|up to 5 memories| R2[Each prompt<br/>in Claude Code]
    M -->|matching memories| R3[Agent tools: recall]
    subgraph R["Reads"]
        direction TB
        R1
        R2
        R3
    end
    classDef db fill:#7C3AED22,stroke:#7C3AED,stroke-width:2px
    class M db
```

Read [How it works](02-how-it-works.md) for the tour, [Hooks](06-hooks.md) for each lifecycle step and [Architecture](03-architecture.md) for the deep dive.

## Documentation map

| I want to… | Read |
|---|---|
| Get running in five minutes | [Quickstart](00-quickstart.md) |
| Install on any agent | [Installation](01-installation.md) |
| Configure embeddings, decay, env vars | [Configuration](04-configuration.md) |
| Use the commands, CLI and MCP tools | [Commands](05-commands.md) · [MCP tools](08-mcp-tools.md) |
| Understand hooks and skills | [Hooks](06-hooks.md) · [Skills](07-skills.md) |
| Know what leaves the machine | [Security and privacy](17-security.md) |
| Compare with Mem0, Letta, Zep and others | [Comparison](12-comparison.md) |
| Fix a problem | [Troubleshooting](09-troubleshooting.md) |
| Contribute or release | [Contributing](../CONTRIBUTING.md) · [Publishing](11-publishing.md) |

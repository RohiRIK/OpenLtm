# OpenLTM Documentation

Read top to bottom for a guided path, or jump to what you need.

| # | Doc | For |
|---|-----|-----|
| 00 | [Quickstart](00-quickstart.md) | Zero to working memory in five minutes |
| 01 | [Installation](01-installation.md) | Every install path + requirements |
| 02 | [How It Works](02-how-it-works.md) | The 30-second tour of the engine |
| 03 | [Architecture](03-architecture.md) | C4 diagrams, ADRs, the deep dive |
| 04 | [Configuration](04-configuration.md) | Every setting and its default |
| 05 | [Commands](05-commands.md) | All `/openltm:*` commands and flags |
| 06 | [Hooks](06-hooks.md) | What fires, and when |
| 07 | [Skills](07-skills.md) | The skill surface |
| 08 | [MCP Tools](08-mcp-tools.md) | The `mcp__plugin_openltm_memory__*` tool API |
| 09 | [Troubleshooting](09-troubleshooting.md) | Diagnose and fix common issues |
| 10 | [Hermes Integration](10-hermes-plugin.md) | Install/run OpenLTM as the Hermes memory provider |
| 11 | [External Distribution](11-publishing.md) | Every channel — npm, the Claude marketplace, the Hermes catalog, ClawHub — with links and status |
| 12 | [Comparison](12-comparison.md) | How other LTM tools solve the same problem, and how self-improvement differs |
| 13 | [Janitor](13-janitor.md) | Run the janitor without graph-server: CLI, SessionEnd hook, systemd/launchd timers |
| 14 | [Memory versus authority](memory-versus-authority.md) | Conceptual separation of LTM from action approval |
| 15 | [Local embeddings](15-local-embeddings.md) | Turn on search by meaning with a local llama.cpp server, in five minutes |
| 16 | [Collections](16-collections.md) | Structured types the agent defines (hosts, releases, endpoints) and the records in them |
| 17 | [Security and privacy](17-security.md) | What stays local, what can leave the machine, secret scrubbing, PII masking, native-code loading |
| 18 | [Hive mode](18-hive-mode.md) | Opt-in shared memory between agents, with per-agent read/write grants (closed by default) |
| 19 | [OpenLTM and built-in memory](19-built-in-memory.md) | When Claude Code's own memory is enough, when it isn't, and what we measured |
| — | [Reference](reference.md) | The full feature list, Claude Code commands, terminal walkthrough and supported-agent table moved out of the README |

**Top-level docs** live at the repository root: [README](../README.md) · [Changelog](../CHANGELOG.md) · [Contributing](../CONTRIBUTING.md).

**Internal specs** (product vision, roadmap, schema, UX) live in [`internal/`](internal/) — design references for maintainers, not user-facing guides.

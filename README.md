<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/logo-light.svg">
  <img src="assets/logo-light.svg" alt="OpenLTM" width="420">
</picture>

**One memory for all your coding agents. Claude Code, OpenCode, Pi, OpenClaw and Hermes can share what you teach them, in one file on your machine.**

[![npm](https://img.shields.io/npm/v/@rohirik/openltm-core?style=flat-square&logo=npm&label=npm&color=7C3AED)](https://www.npmjs.com/package/@rohirik/openltm-core) [![CI](https://img.shields.io/github/actions/workflow/status/RohiRIK/OpenLtm/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/RohiRIK/OpenLtm/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/github/license/RohiRIK/OpenLtm?style=flat-square&color=4F46E5)](LICENSE)

Available on: [npm](https://www.npmjs.com/package/@rohirik/openltm-core) · [ClaudePluginHub](https://www.claudepluginhub.com/plugins/rohirik-openltm) · [ClawHub](https://clawhub.ai/rohirik/plugins/openclaw-ltm) · [Hermes](https://hermes-agent.nousresearch.com/docs/plugins/openltm) · [Pi](https://pi.dev/packages/@rohirik/pi-ltm) · [Glama](https://glama.ai/mcp/servers/RohiRIK/OpenLTM)

<img src="assets/demo.gif" alt="Terminal demo: memory learn stores a decision, a new shell starts, and memory recall finds it" width="820">

</div>

## Quick start

In Claude Code:

```bash
claude plugin marketplace add RohiRIK/OpenLtm
claude plugin install openltm@OpenLtm
```

Restart Claude Code. The hooks wire themselves and the database is created on first run.

## Claude Code already has memory. Why this?

Often you don't need it. If you use only Claude Code and a project has up to about a hundred things to remember, its [built-in memory](https://code.claude.com/docs/en/memory) is simpler and works well.

OpenLTM is for when you outgrow that:

- **More than one agent.** They can all read and write the same memory. Hermes keeps its own file until you [connect it](docs/10-hermes-plugin.md#sharing-one-memory-with-claude-code-2171).
- **A long memory.** Built-in memory loads the first 200 lines or 25 KB of its index. OpenLTM starts with about 2 KB and brings in what matches each prompt.
- **More control.** Review what gets saved, search it, see its history, restore a backup.

Its weak spot: the default search matches words, so a question in very different words can miss. [Side-by-side comparison, with measurements](docs/19-built-in-memory.md).

## Supported agents

- **[Claude Code](docs/01-installation.md#option-a--marketplace-recommended)**: plugin from this repo's marketplace (above).
- **[OpenCode](packages/adapter-opencode/README.md)**: `bunx @rohirik/openltm-core --opencode`
- **[Pi](packages/adapter-pi/README.md)** (experimental): `bunx @rohirik/openltm-core --pi`
- **[OpenClaw](packages/adapter-openclaw/README.md)**: `openclaw plugins install clawhub:@rohirik/openclaw-ltm --accept-capabilities`
- **[Hermes](docs/10-hermes-plugin.md)**: `hermes plugins install openltm`
- **[Antigravity CLI (read-only project recall)](plugins/antigravity/README.md)**: local plugin
- **[Any MCP host](docs/08-mcp-tools.md)**: `bunx @rohirik/openltm-core mcp-serve`
- **[Shell, cron or CI](docs/05-commands.md)**: `bunx @rohirik/openltm-core memory recall --query "docker rate limit"`

More install options (bunx, git clone, upgrades): [Installation](docs/01-installation.md).

## Features

- **Remembers between sessions.** Decisions, conventions and gotchas you save come back in the next session. In Claude Code, the most relevant ones are also added to each prompt.
- **Stays on your machine.** Your memories live in one local SQLite database, with no account and no telemetry. Optional cloud providers (embeddings, the LLM janitor, S3/R2 sync) stay off unless you turn them on. Search works without any AI model; turn on [search by meaning](docs/15-local-embeddings.md) with a local server if you want it.
- **Shared by all your agents.** Point Claude Code, OpenCode, Pi, OpenClaw and Hermes at the same file and they share one memory.
- **Keeps itself tidy.** Unimportant memories fade over time, memories tied to a file are flagged when a commit in Claude Code changes it, and a browser view lets you review them.

The full feature list, in-session commands and configuration: [Reference](docs/reference.md).

## How it works

<!-- The diagram source is kept in docs/reference.md ("README diagram"), so it stays editable. -->
<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/how-it-works-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/how-it-works-light.svg">
  <img src="assets/how-it-works-light.svg" alt="How OpenLTM works: on the left, writes into the local SQLite database openltm.db come from the agent tool learn and from the janitor at session end (at most every 6h, dotted arrow). On the right, reads go out of the database: project context and a memory index when a session starts, up to 5 memories on each prompt in Claude Code, and matching memories for the agent tool recall." width="100%">
</picture>
</p>

## Documentation

Everything else is in the [docs](docs/README.md).

## License

MIT, by [RohiRIK](https://github.com/RohiRIK). Contributions welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

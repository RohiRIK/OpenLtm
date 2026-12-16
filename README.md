<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/logo-light.svg">
  <img src="assets/logo-light.svg" alt="OpenLTM" width="420">
</picture>

**Long-term memory for AI coding agents. Your memories live in one local SQLite database.**

[![npm](https://img.shields.io/npm/v/@rohirik/openltm-core?style=flat-square&logo=npm&label=npm&color=7C3AED)](https://www.npmjs.com/package/@rohirik/openltm-core)
[![CI](https://img.shields.io/github/actions/workflow/status/RohiRIK/OpenLtm/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/RohiRIK/OpenLtm/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/RohiRIK/OpenLtm?style=flat-square&color=4F46E5)](LICENSE)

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

## Supported agents

- **[Claude Code](docs/01-installation.md#option-a--marketplace-recommended)**: plugin from this repo's marketplace (above).
- **[OpenCode](packages/adapter-opencode/README.md)**: `bunx @rohirik/openltm-core --opencode`
- **[Pi](packages/adapter-pi/README.md)** (experimental): `bunx @rohirik/openltm-core --pi`
- **[OpenClaw](packages/adapter-openclaw/README.md)**: `openclaw plugins install clawhub:@rohirik/openclaw-ltm --accept-capabilities`
- **[Hermes](docs/10-hermes-plugin.md)**: `hermes plugins install openltm`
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

## Documentation

Everything else is in the [docs](docs/README.md).

## License

MIT, by [RohiRIK](https://github.com/RohiRIK). Contributions welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

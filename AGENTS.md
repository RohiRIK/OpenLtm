# OpenLTM — agent instructions

Host-agnostic guidance for any AI coding agent working in this repo (Claude Code reads `CLAUDE.md`; OpenCode and other tools read this file). OpenLTM gives agents persistent semantic memory across sessions via a local SQLite database.

## Using memory

The memory tools are exposed over MCP as `recall`, `learn`, `context`, `forget`, `relate` (in Claude Code, prefixed `mcp__plugin_openltm_memory__*`). The goal is automatic knowledge retrieval and capture — use judgment, not a call before every sentence.

- **`recall`** before a non-trivial task, or when the work touches past decisions or an unfamiliar area. Skip for trivial one-liners.
- **`learn`** after discovering a non-obvious pattern, architectural decision, or gotcha worth keeping across sessions.
- **`context`** at session start or when switching projects, to restore goals, decisions, and gotchas.

Categories: `preference | architecture | gotcha | pattern | workflow | constraint`. Importance `5` never decays; everything else ages out as it goes unused.

The full tool list (including `context_add`, `proposals`, `revalidate`, `graph`) and the memory contract live in [`skills/Ltm/SKILL.md`](skills/Ltm/SKILL.md); memory curation is [`skills/MemoryReview/SKILL.md`](skills/MemoryReview/SKILL.md).

## Working in this repo

- **Runtime is Bun**, not npm/node. Use `bun`, `bunx`, `bun test`.
- **Tests + typecheck must pass**: `bun run test && bun run typecheck`.
- **Tests run with an isolated HOME** — `bun run test` (or `bun run test:isolated <paths>`) points `HOME`/`CLAUDE_CONFIG_DIR` at a temp dir and fails if the real `~/.claude` changes. Bare `bun test` is refused by the preload unless `HOME` is a temp dir (`HOME=$(mktemp -d) bun test <paths>`).
- **Bump the version** on any change — `bun run bump <version>` then `bun run verify-version` (it gates all version sources: `package.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, and every `packages/*/package.json`; the README's npm badge updates itself).
- **No secrets, no database files** in commits. `data/*.db*` is gitignored; keep it that way.

## Shipping to OpenCode

Installing OpenLTM into OpenCode (`bunx @rohirik/openltm-core --opencode`) registers only the memory plugin. OpenCode 2.x uses `plugins`; OpenCode 1.x uses `plugin` with a compatible pin. The installer preserves configs it cannot parse.

## Releasing

Bump versions, add a `CHANGELOG.md` entry, and merge to `main`. The owner then runs **Actions → Release (one click)**, which tags the commit, creates the GitHub Release, and publishes to npm and ClawHub via OIDC (no stored token). A hand-pushed tag publishes npm only. The Hermes catalog pin is a separate re-pin PR to NousResearch. Full detail in `CONTRIBUTING.md`.

## Docs

User-facing docs are in [`docs/`](docs/README.md); internal design specs in [`docs/internal/`](docs/internal/README.md).

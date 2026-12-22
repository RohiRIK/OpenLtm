# OpenLTM Plugin — Long-Term Memory for AI coding agents

This plugin provides persistent semantic memory across sessions via a local SQLite database.

## Rules

The goal is automatic knowledge retrieval and capture — not a call before every sentence. Use judgment.

1. Call `recall` before a non-trivial task, or when the work touches past decisions or an unfamiliar area. Skip it for trivial one-liners.
2. Call `learn` after discovering a non-obvious pattern, architectural decision, or gotcha worth keeping across sessions.
3. Call `context` at session start or when switching projects, to restore goals, decisions, and gotchas.

## Development Workflow

Every task follows this workflow:

1. **Plan** — Define requirements, check existing patterns with `recall`
2. **Implement** — Write the code
3. **Learn** — After any non-obvious decision, call `learn` to preserve it
4. **Verify** — `bun run typecheck && bun run test && bun run verify-version`; after touching `hooks/src/GitCommit.ts` or `hooks/lib/llmExtract.ts`, also `bun run build:hooks`

## Version Bump

After any change to a file in this repo, bump the version in all of these; they must match exactly:

- `package.json`
- `.claude-plugin/plugin.json`
- `.claude-plugin/marketplace.json` → `metadata.version` **and** `plugins[0].version`
- each `packages/*/package.json` (`openltm-core`, `adapter-openclaw`, `adapter-opencode`, `adapter-pi`)
- `hermes/openltm_hermes/plugin.yaml`
- `plugins/antigravity/plugin.json`

The README's npm badge updates itself from the registry; it is not a version source.

`bun run bump <version>` updates these; `bun run verify-version` is the gate and fails if any are out of sync. Run it before committing. Also confirm `claude plugin validate .` passes.

**Why:** The Claude Code plugin marketplace detects new versions via `.claude-plugin/plugin.json`. If it is not bumped, "Update now" does nothing. Mismatched `packages/*` versions break the npm publish (the `workspace:*` → `^<version>` rewrite). This holds for one-line fixes too.

## Release & Publish

Publishing the `@rohirik/*` npm packages is automated and **tokenless** (npm OIDC trusted publishing):

1. Bump versions (above) and add a `## [X.Y.Z]` entry to `CHANGELOG.md`; merge to `main`.
2. The owner runs **Actions → Release (one click)** on `main` (`.github/workflows/release-button.yml`). It verifies versions, changelog and green CI on that commit, tags it, creates the GitHub Release from the changelog, dispatches **Publish** at the tag (all four `@rohirik/*` packages to npm via OIDC with provenance, then `@rohirik/openclaw-ltm` to ClawHub via OIDC), and opens a PR running `catalog:sync` for the tag. A hand-pushed `vX.Y.Z` tag still works but publishes npm only; ClawHub then needs a dispatch of `publish.yml` at the tag.
3. The upstream **Hermes Plugin Catalog** re-pin is a PR to `NousResearch/hermes-agent`; it stays manual.

No `NPM_TOKEN` or ClawHub token is stored — auth is via GitHub OIDC, configured as a Trusted Publisher per package on npmjs.com and on ClawHub. See `CONTRIBUTING.md` and `docs/11-publishing.md` for the full flow.

## Schema & Migrations

New migrations go in `packages/openltm-core/migrations/` (the only copy; `schema.sql` is `packages/openltm-core/src/schema.sql`). Touching a migration → check `hermes/schema.sql` too.

## Cache Sync

During local development, the plugin system reads from the cache at
`~/.claude/plugins/cache/OpenLtm/openltm/<version>/`, not the source repo. Changes take effect when the cache is patched directly, or when the user clicks "Update now" after a version bump.

## Memory Contract

Tool names, the recall-before / learn-after ritual, memory categories, and the Spec/Plan phase map all live in the **Ltm** skill (`skills/Ltm/SKILL.md`, details in `skills/Ltm/reference/`) — the single source of truth. It auto-loads on memory work; read that file directly if you need the names mid-task. Memory curation (pending proposals, stale flags, duplicates) is the **MemoryReview** skill.

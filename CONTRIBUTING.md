# Contributing to OpenLTM

Thanks for helping build open memory for AI coding agents. This guide covers the development setup, the rules that keep a release shippable, and how to get a change merged.

---

## Ground rules

- **Bun, not npm.** The runtime, test runner, and bundler are all Bun. Don't add `npm`/`node` to runtime paths.
- **Open an issue first** for anything non-trivial, so we can agree on the approach before you write code.
- **Conventional Commits.** `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`, `perf:`, `ci:`.
- **No secrets, ever.** No API keys, tokens, or database files in commits. The repo ignores `data/*.db*` and runs a secret scan — keep it that way.

---

## Development setup

```bash
git clone https://github.com/RohiRIK/OpenLtm
cd OpenLtm
bun install
```

`bun install` in a checkout does **not** touch your `~/.claude` — it no longer wires hooks into your global settings (it used to add one more set per clone or worktree). To run this checkout's hooks in your own Claude Code, load it for one session with `claude --plugin-dir .`, or wire it with `bash install.sh` (or `LTM_WIRE_HOOKS=1 bun install`). Re-wiring replaces any LTM hooks from other checkouts instead of adding duplicates.

The project is a Bun workspace. The storage engine lives in `packages/openltm-core`; host adapters live in `packages/adapter-opencode` and `packages/adapter-pi`.

### Useful scripts

| Command | What it does |
|---------|-------------|
| `bun run test` | Run the test suite with `HOME`/`CLAUDE_CONFIG_DIR` isolated to a temp dir (fails if the real `~/.claude` changes) |
| `bun run test:isolated <paths>` | Same isolation, for chosen test files |
| `bun run typecheck` | `tsc --noEmit` across the project |
| `bun run build:hooks` | Bundle the git hook (`hooks/GitCommit.bundle.mjs`) |
| `bun run dev:mcp` | Run the MCP server locally |
| `bun run dev:server` | Run the graph visualizer against a local DB |
| `bun run migrate` | Apply schema migrations to a local DB |
| `bun run verify-version` | Check that all version sources agree |
| `bun run check:published` | Compare npm's published versions against the repo; fails only if npm holds a version the repo does not (`--strict` to also fail on lag) |
| `bun run check:monthly` | Run the monthly maintenance sweep: tests, typecheck, version sync, bun audit, and optional local scanners (`--json` for a machine-readable summary) |
| `bun run bump` | Bump the version across every required file |
| `bun run qa:smoke` | End-to-end smoke: the MCP server over stdio, every hook as a subprocess, default-database continuity, the semantic path against a stub embeddings server, the built adapters under Node/Bun, and the graph server's network guards |
| `bun run qa:ui` | Verify a production Graph build in Chromium against a seeded, disposable database (build Graph first) |
| `bash scripts/qa/package-smoke.sh` | Pack the core, install it outside this repository, and verify the installed CLI without publishing |
| `bun run test:e2e` | The graph-app Playwright suite on its own |
| `bun run scripts/qa/prompt-recall-eval.ts` | Prompt-recall precision/recall on the labelled corpus |
| `bun scripts/mcp-probe.ts` | Start the plugin's MCP server the way Claude Code does and report why it would fail to connect |
| `bun scripts/unwire-legacy-hooks.ts [--check]` | List or remove OpenLTM hooks left in `~/.claude/settings.json` (backs the file up first) |

---

## The version-bump rule

A release is only picked up if **every** version source agrees. The marketplace reads `.claude-plugin/plugin.json` — bumping `package.json` alone does nothing.

Every release must bump all of:

1. `package.json`
2. `.claude-plugin/plugin.json`
3. `.claude-plugin/marketplace.json` — **both** `metadata.version` and `plugins[0].version`
4. each `packages/*/package.json`

The README's npm badge updates itself from the registry, so it needs no edit.

`bun run bump` does this for you; `bun run verify-version` fails CI if anything is out of sync. Run it before you push.

---

## Tests

New behavior needs tests. Bug fixes start with a failing test that the fix turns green.

```bash
bun run test
bun run typecheck
```

Tests never touch your real `~/.claude`: a `bunfig.toml` preload refuses to run unless `HOME` is a temp dir. For a single file use `bun run test:isolated <path>` or `HOME=$(mktemp -d) bun test <path>`.

Both must pass before a PR is reviewable. For changes to hooks, the MCP server, adapters or the graph app, also run `bun run qa:smoke` and `bun run qa:ui`; they exercise the real processes, not mocks. CI runs the installed core and adapter package smoke and the production Graph browser suite in the Linux check. To run the same Graph suite locally, use Node 24 and free ports 7331/7332:

```bash
(cd graph-app && bun install --frozen-lockfile && PLAYWRIGHT_BROWSERS_PATH=0 ./node_modules/.bin/playwright install chromium && NEXT_TELEMETRY_DISABLED=1 bun run build)
bun run qa:ui
```

Set `PLAYWRIGHT_CHROMIUM` to the path to an existing browser if needed. For iterating on the dev server, the Playwright specs remain available via `bun run test:e2e`.

---

Before promoting a candidate with storage or packaging changes, run `bash scripts/qa/package-smoke.sh --from-version MAJOR.MINOR.PATCH` with the current published stable version. This installs both versions in temporary directories and checks that the candidate can read an existing memory and the previous CLI can reopen the synthetic database after candidate writes. It does not use your actual database or guarantee rollback for every schema change.


## Pull requests

Open pull requests against `dev`. `main` only receives reviewed `dev` → `main` promotion pull requests at release time.

`main` is protected: force-pushes and deletions are blocked, and a PR into `main` needs passing required checks and 0 approving reviews; maintainers review.

1. Branch from `dev`.
2. Make the change with tests; keep the diff focused.
3. `bun run test && bun run typecheck && bun run verify-version`.
4. Open a PR describing **what** changed and **why**. Link the issue.
5. CI runs typecheck, tests, and a security scan on Linux. CI must be green before merge; maintainers review. The macOS tests run after a merge to `main`, and a release needs them green.

---

## Releasing (maintainers)

1. `bun run bump <version>` and add a `CHANGELOG.md` entry under `## [<version>]`.
2. Merge to `main` and wait for CI to pass. Several merged PRs can go out in one release.
3. **Actions → Release (one click) → Run workflow** on `main`. It checks that every version reference matches and the changelog has the section, that the version is not tagged yet and that CI passed on that commit; then it tags the commit, creates the GitHub Release, dispatches Publish at the tag (the `@rohirik/*` packages to npm, then `@rohirik/openclaw-ltm` to ClawHub), and opens a PR pinning `hermes/plugin-catalog/openltm.yaml` to the tag. Merge that PR (it is opened with a `rohirik-release` GitHub App token, so CI runs on it). npm and ClawHub publishing is all OIDC — no stored tokens.
4. **Hermes Plugin Catalog** upstream is still manual: open a re-pin PR against `NousResearch/hermes-agent` (see [`docs/11-publishing.md`](docs/11-publishing.md#3-hermes-plugin-catalog--live)).

Pushing a `v<version>` tag by hand still works, but publishes npm only: dispatch `publish.yml` at the tag for ClawHub (see [`docs/11-publishing.md`](docs/11-publishing.md#publishing-to-clawhub--dispatch-after-npm)).

---

## Project layout

```
.claude-plugin/   plugin + marketplace manifests
agents/           subagent definitions
commands/         /openltm:* slash commands
hooks/            session + git hooks (src/ + bundled output)
packages/         openltm-core + host adapters (Bun workspace)
skills/           skill definitions
src/              MCP server, graph server, migrations
docs/             user-facing documentation (numbered)
docs/internal/    product + design specs (PRD, ROADMAP, DB-SPEC, UX-SPEC)
graph-app/        memory graph visualizer (Next.js)
```

---

Questions? [Open an issue](https://github.com/RohiRIK/OpenLtm/issues).

# MCP Tools

OpenLTM exposes its memory layer through the [Model Context Protocol](https://modelcontextprotocol.io). You don't invoke these directly — Claude and the hooks call them under the hood. Think of them as the plugin's private API.

If you ever need to call them yourself (e.g. from a custom hook or script), this is the surface. The server reports the `@rohirik/openltm-core` package version in its `initialize` handshake.

---

## The tools

| Tool | Description |
|------|-------------|
| `recall` | Search memories. Hybrid full-text + semantic search fused with Reciprocal Rank Fusion (see [How recall ranks](#how-recall-ranks)). Optional `workspace_id` / `agent_id` filters. Results carry a `stale` flag and stale memories are downranked. Pass `includePrivate: true` to include memories tagged `private` (default omitted). |
| `get` | Fetch one memory by id after compact recall. Private-tagged memories return `{ ok:false, error:"private" }` unless `includePrivate: true`. |
| `learn` | Store or reinforce a memory. Deduplicates automatically. Optional `files` param anchors the memory to repo-relative paths it references; optional `project` scopes it to one project (the current one by default when `files` is given, otherwise global); optional `workspace_id` / `agent_id` scope it; optional `origin` (`owner-statement`, `agent-observation` (default), `external-source`, `historical-approval`, `proposal`) records where the claim came from (see [Memory versus authority](memory-versus-authority.md)). The owner restating a memory upgrades it to `owner-statement`; nothing else changes an origin. The SessionStart index lists project memories with importance ≥ 3 (≥ 2 when embeddings are on) and globals with importance ≥ 4, up to `injectTopN` — a lower-importance global surfaces through `recall` and prompt recall. |
| `forget` | Delete a memory by ID. Cascades to relations. |
| `stale` | List active memories a commit flagged stale (code-anchored invalidation), newest first, with `stale_flagged_at` and `stale_reason`. Optional `project` (its memories plus globals), `limit` (default 50, max 200), `includePrivate`. |
| `revalidate` | Clear a memory's stale flag after review — the code changed but the memory is still correct. Use `forget` when it's actually wrong. |
| `relate` | Create a typed relationship between two memories. |
| `graph` | Traverse the memory graph from seed nodes. |
| `admin_audit` | Query the audit log (insert, update, forget, redact, …) with before/after snapshots. |
| `context` | Restore a project: goal, decisions, gotchas, recent progress, plus globals (importance ≥ 4) and project-scoped memories. `project` is optional. |
| `context_items` | List context items by type (goal/decision/progress/gotcha). `project` is optional. |
| `context_add` | Record a goal, decision, gotcha, or progress note for a project. `project` is optional. |
| `proposals` | List, accept, or reject memories proposed by end-of-session evaluation. |
| `stats` | Counts over the store, or over one `project` plus globals: `active`, `byStatus`, `byCategory`, `byImportance`, `stale`, `private`, `embedded` (active memories with a vector; `0` means recall is full-text only) and `pendingProposals`. |
| `collection` | `{action: list\|describe\|define\|evolve\|archive}`: structured types the agent defines (servers, releases, endpoints…). `define` refuses a near-duplicate of an existing type unless `force`; `evolve` is additive only. See [Collections](16-collections.md). |
| `record` | `{action: put\|get\|query\|archive, collection}`: validated records in a collection. `put` upserts by the key field (`merge` updates only the given fields); `query` filters by field (`eq`, `neq`, `lt`, `lte`, `gt`, `gte`, `in`, `contains`, `exists`) and/or full-text `text`. Values that look like secrets are refused. See [Collections](16-collections.md). |
| `hive_status`, `hive_recall`, `hive_learn`, `hive_forget`, `hive_request_access` | Only registered when the host opted in to [hive mode](18-hive-mode.md) (`LTM_HIVE=1`): shared memory between agents, gated by per-agent `read`/`write` grants the owner gives with `ltm hive`. |

### Optional `project`

`context`, `context_items` and `context_add` take an optional `project` (the LTM registry name). When it's omitted, the server uses the current project — the plugin resolves it from the server's working directory exactly like the hooks do (registry exact or longest-prefix match, else the git repo root's folder name, else the working directory's). If no project can be resolved (e.g. a host that supplies no default — `bunx @rohirik/openltm-core mcp-serve` now defaults to its working directory), the tool returns an error asking for `project`. `context` echoes the project it used: `{ project, goal, decisions, gotchas, progress, globals, scoped }` — context items as written by `context_add` and the hooks, memories egress-scrubbed. `learn` returns the `project_scope` it stored the memory under (`null` = cross-project).

Hosts embedding the server pick the default with `buildMcpServer({ defaultProject: () => "<name>" })` / `startMcpServer({ defaultProject })`.

### Records in `recall` and `context`

`recall` also appends up to 3 matching collection records after the memories, each with `type: "record"`, when a `query` is given and no `category` (turn it off with `includeRecords: false`). `context` lists the collections that exist.

### `context_add`

```json
{ "type": "goal" | "decision" | "gotcha" | "progress", "content": "…", "project": "optional" }
```

Writes through the same DAO the hooks use: a `goal` replaces the project's current goal, `decision` and `gotcha` are permanent, `progress` keeps only the most recent entries. Returns `{ "ok": true, "project": "<name>", "type": "<type>" }` once the row is committed.

### `proposals`

```json
{ "action": "list" | "accept" | "reject", "session_id": "for accept/reject", "index": 0 }
```

- `list` → `{ count, proposals: [{ session_id, index, content, category, importance, source, generated_at }] }`, highest importance first.
- `accept` stores the proposal as a memory (via `learn`) and removes it from the queue; `reject` discards it. Both return `{ ok, action, session_id, index }` and require `session_id` + `index` from a `list` call.
- Indexes shift after every accept/reject — list again before acting on the next one. A missing, malformed (path-like) or stale `session_id` / `index` returns an error and changes nothing.

Proposals live in `${CLAUDE_PLUGIN_DATA}/proposals/<session_id>.json`.

---

## Tool annotations

Every tool carries a `title` and MCP [tool annotations](https://modelcontextprotocol.io/specification/2025-06-18/server/tools#tool-annotations), so clients can tell reads from writes. All tools work on the local memory store only (`openWorldHint: false`).

| Tool | `readOnlyHint` | `destructiveHint` | `idempotentHint` |
|------|:-:|:-:|:-:|
| `recall`, `get`, `context`, `context_items`, `graph`, `admin_audit`, `stale`, `stats` | ✅ | — | — |
| `learn`, `context_add`, `collection`, `record` | ❌ | ❌ | ❌ |
| `relate`, `revalidate` | ❌ | ❌ | ✅ |
| `forget` | ❌ | ✅ | ✅ |
| `proposals` | ❌ | ✅ (reject discards) | ❌ |

`recall` and `context` do bump usage counters (`recall_count`, `last_used_at`) that feed decay; that bookkeeping is not treated as a user-visible write.

---

## How recall ranks

1. **Query cleanup.** Common English stopwords (`how`, `do`, `we`, `the`, …) and 1-character tokens are dropped, so "how do we handle database migrations" searches for `handle`, `database`, `migrations`. Words of 4+ letters match as prefixes with a light plural fold (`migrations` also finds `migration`). If only stopwords were typed, the original words are searched instead.
2. **Two retrievers.** FTS5 (BM25 order, top 50) and, when an embeddings provider is configured, a semantic search over stored embeddings run **in parallel on every query**. Previously the semantic search only ran when full-text search found fewer results than `limit`.
3. **Fusion.** Both lists merge with Reciprocal Rank Fusion: `score = Σ 1 / (60 + rank)`. A memory found by both retrievers outranks one found by either alone.
4. **Recall v2 scoring on top.** Fused relevance leads; importance, decay, project scope, recall frequency, staleness, and near-duplicate demotion nudge near-ties.

Recall falls back to **full-text only**, with identical results, when any of these is true:

- `ltm.semanticFallback` is `false` in config
- the embeddings provider is `"disabled"` (config or `LTM_EMBED_PROVIDER`)
- the provider is unreachable, errors, or takes longer than 2 s
- the caller passes `semantic: false` to core `recall()` (for hot paths)

`explainer.ftsRank` in verbose results is BM25 relative to the best full-text hit (1 = best match). `explainer.semanticScore` is the cosine similarity.

### Workspace and agent filters

`recall({ workspace_id })` returns memories learned with that `workspace_id` plus memories with no workspace; `agent_id` works the same way. `learn` persists both fields.

### Time, intent and adaptive cutoff (2.23.0)

- **Event time.** `learn` takes `occurred_at` (ISO date or datetime): when the fact happened, as opposed to when it was stored. Unknown stays `NULL` and ranking falls back to `created_at`. Reinforcing a memory fills an unknown `occurred_at` but never overwrites a known one.
- **Point-in-time recall.** `recall` takes `as_of`: only memories that had happened by then, including ones superseded *after* that moment. A bare date means the end of that day. An `as_of` recall does not bump recall counts.
- **Query intent.** Recall detects two shapes of question. *Recency* ("latest", "current", "most recent", "now") boosts newer memories by event time. *Aggregate* ("all", "every", "list", "how many") keeps the full result list. Verbose results report the detected `intent`.
- **Adaptive cutoff.** By default recall drops tail hits whose match strength (the stronger of relative BM25 and relative semantic similarity) is under 30% of the best hit, never returning fewer than 3. Pass `adaptive: false` for a fixed-size list; aggregate questions skip the cutoff.

### Superseding with a relation (2.23.0)

`learn` takes `supersedes: { id, relation }`, where `relation` is:

| relation | Effect |
|----------|--------|
| `updates` (default) | The old memory is marked superseded (`supersede_kind: "updates"`); the new one replaces it. |
| `retracts` | Same, but `supersede_kind: "retracts"`: the old claim was wrong, not just outdated. |
| `extends` | Both stay active; a `refines` relation links them. |

The result carries `supersede: { applied, reason? }`. An agent cannot retire an `owner-statement` memory: the request becomes a `contradicts` relation with reason `owner_statement_protected`, and the owner decides. Other refusals: `not_found`, `not_active`, `self`. Superseded memories returned by an `as_of` recall show `status`, `superseded_by`, `superseded_at` and `supersede_kind`.

---

## When each tool runs

- **`recall`** — called before non-trivial work (the `Ltm` skill's ritual), and by `/openltm:memory recall`; the `UserPromptSubmit` hook does its own lightweight full-text recall per prompt
- **`learn`** — called after a durable discovery (the `Ltm` skill's ritual), on `proposals` accept, and by `/openltm:memory learn`
- **`forget`** — fired by `/openltm:memory forget <id>`
- **`revalidate`** — clears a stale flag set by code-anchored invalidation; also cleared automatically when the memory is re-confirmed via `learn`
- **`relate`** — fired by `/openltm:memory relate <src> <tgt> <type>`, and by `autoRelate: true` in config
- **`graph`** — fired by graph-server HTTP API; available to custom tools
- **`context`** — fired by the `SessionStart` hook to inject project context
- **`context_items`** — fired by `/openltm:project analyze` to render the context panel
- **`context_add`** — called by the model when a goal, decision, gotcha, or milestone should outlive the session
- **`proposals`** — reviewing what end-of-session evaluation wants to remember before it's stored

---

## Relationship types

`relate` accepts these types: `supports`, `contradicts`, `refines`, `depends_on`, `related_to`, `supersedes`.

In the graph app (`localhost:7332`), select a memory to see its links, each described in words, or open a project's **Connections** page to show one type at a time.

---

---

## Private tag (`private`)

Memories tagged `private` are **omitted by default** from auto-recall, SessionStart inject, MCP `recall`/`get`/`context`, markdown/graph export, and janitor embed/dedup/archive candidate scans.

Pass `includePrivate: true` on `recall` / `get` to opt in.

**private ≠ encrypted** — content remains plaintext in SQLite. The tag is a visibility filter only, not encryption or access control against a DB reader.


## See also

- [README](../README.md) — back to the top
- [Architecture](03-architecture.md) — how the MCP server fits in the container diagram
- [Commands](05-commands.md) — the slash-command surface that wraps these tools

---
description: "USE WHEN running schema migrations, backing up or restoring the memory database, scanning memories for secrets, or querying the memory audit log. Groups migrate | backup | scan | audit. (The graph server moved to /openltm:server.)"
argument-hint: "<migrate|backup|scan|audit> [args]"
allowed-tools: ["Bash", "mcp__plugin_openltm_memory__admin_audit"]
---

Arguments: `$ARGUMENTS`

Parse the first word of the arguments as `<subcommand>`. Pass remaining words as `<args>`.

If no subcommand given, show:

```
Usage: /openltm:admin <subcommand>

  migrate [status|up|down|reset|--accept-checksums|--legacy] — schema migrations + legacy DB detection
  backup  [list|create|restore]             — list or make database backups; how to restore one
  scan    [--project X] [--dry-run]         — scan memories for secrets and redact
  audit   [--memory-id N] [--op <op>] [--session <id>] [--since <iso>] [--limit N]
                                            — query the memory write audit log
```

---

## migrate

Manage versioned LTM schema migrations and legacy DB path migration.

| Arg | Action |
|-----|--------|
| `status` (default) | Show applied and pending migrations + check for legacy DB |
| `up` | Apply next pending migration |
| `down` | Rollback last applied migration |
| `reset` | Rollback ALL (requires confirmation) |
| `--accept-checksums` | Back up the DB, then re-record the checksum of each applied migration whose file changed (fixes a "checksum mismatch" refusal; no migration SQL runs, no data changes) |
| `--legacy` | Trigger legacy `~/.claude/memory/openltm.db` → plugin data migration |

```bash
CLAUDE_PLUGIN_DATA="${CLAUDE_PLUGIN_DATA}" bun run "${CLAUDE_PLUGIN_ROOT}/packages/openltm-core/src/migrations.ts" --<arg>
```

For `--accept-checksums`, the arg is passed as-is (`--accept-checksums`).

For `reset`: ask user to confirm with "yes" before running.

After schema migration check, also detect legacy DB:

```bash
[ -f "$HOME/.claude/memory/openltm.db" ] && [ ! -f "${CLAUDE_PLUGIN_DATA}/openltm.db" ] && echo "⚠ Legacy DB found at ~/.claude/memory/openltm.db. Run /openltm:admin migrate --legacy to migrate it."
```

When `--legacy` is the argument:

```bash
bun "${CLAUDE_PLUGIN_ROOT}/scripts/migrate-db.ts"
```

---

## backup

`list` (default) and `create`:

```bash
LTM_DB_PATH="${LTM_DB_PATH:-${CLAUDE_PLUGIN_DATA}/openltm.db}" bun "${CLAUDE_PLUGIN_ROOT}/packages/openltm-core/src/cli/bin.ts" backup <list|create>
```

`restore` cannot run inside this session, because the MCP server has the database open. Give the user this command with the real paths filled in, to run in a terminal after closing their agents:

```
LTM_DB_PATH=<database path> bun <plugin root>/packages/openltm-core/src/cli/bin.ts backup restore latest
```

---

## scan

> ⚠ Note: new memories are auto-scrubbed on write (via `db.ts`). This scans **existing** memories only.

```bash
bun --eval "
import { Database } from 'bun:sqlite';
await (async () => {
  const { scrubSecrets } = await import('${CLAUDE_PLUGIN_ROOT}/packages/openltm-core/src/secretsScrubber.ts');
  // bun --eval: argv[0] is bun; the rest are this command's arguments.
  const args = process.argv.slice(1);
  const dryRun = args.includes('--dry-run');
  const p = args.indexOf('--project');
  const project = p >= 0 ? args[p + 1] ?? null : null;
  const dbPath = process.env.LTM_DB_PATH || '${CLAUDE_PLUGIN_DATA}/openltm.db';
  if (!(await import('fs')).existsSync(dbPath)) { console.log('No database at ' + dbPath); return; }
  const db = new Database(dbPath);
  const where = project ? \"WHERE status='active' AND project_scope=?\" : \"WHERE status='active'\";
  const rows = db.query('SELECT id, content FROM memories ' + where).all(...(project ? [project] : []));
  let scanned = 0, redacted = 0;
  const typeCounts = {};
  for (const row of rows) {
    scanned++;
    const { scrubbed, redactions } = scrubSecrets(row.content);
    if (redactions.length) {
      redacted++;
      redactions.forEach(r => typeCounts[r] = (typeCounts[r] ?? 0) + 1);
      if (!dryRun) db.run('UPDATE memories SET content=? WHERE id=?', [scrubbed, row.id]);
      else console.log('[dry-run] Memory ' + row.id + ' would redact: ' + redactions.join(', '));
    }
  }
  const typeStr = Object.entries(typeCounts).map(([k,v]) => k+'('+v+')').join(', ');
  console.log('Scanned ' + scanned + ', redacted ' + redacted + (typeStr ? ' ('+typeStr+')' : '') + (dryRun ? ' [dry-run]' : ''));
})();
" -- $ARGUMENTS
```

`--dry-run` is safe to run anytime.

---

## audit

Query the append-only memory audit log (`memory_audit` table). Every write to `memories` (insert, update, forget, redact, etc.) produces a row.

| Flag | Description |
|------|-------------|
| `--memory-id N` | Filter to a specific memory ID |
| `--op <op>` | One of: `insert`, `update`, `forget`, `deprecate`, `supersede`, `redact`, `restore`, `archive` |
| `--session <id>` | Filter by session that triggered the write |
| `--since <iso>` | Only events after this ISO date (e.g. `2026-05-01`) |
| `--limit N` | Max rows to return (default 50) |

Call `mcp__plugin_openltm_memory__admin_audit` with the provided filters and display the result as a table:

```
ID | Memory | Op     | Actor            | Session   | When
---|--------|--------|------------------|-----------|---------------------
42 | 7      | insert | mcp:ltm_learn    | sess_abc  | 2026-05-03 14:22:01
43 | 7      | update | mcp:ltm_learn    | sess_def  | 2026-05-03 15:01:44
44 | 7      | forget | mcp:ltm_forget   | sess_ghi  | 2026-05-03 16:00:00
```

For before/after snapshots, add `--verbose` (maps to `verbose: true` in the MCP call).

---

## server (moved)

The graph visualizer is now its own command. If the subcommand is `server`, do not start anything here — tell the user:

> The graph server moved to `/openltm:server <start|stop|status>`.

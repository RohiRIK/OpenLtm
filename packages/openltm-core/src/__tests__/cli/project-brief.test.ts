import { afterAll, beforeAll, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "openltm-test-brief-"));
const path = join(dir, "brief.db");
const config = join(dir, "config.json");
writeFileSync(config, "{}");
const env = { ...process.env, LTM_DB_PATH: path, LTM_DATA_DIR: dir,
  LTM_CONFIG_PATH: config, LTM_EMBED_PROVIDER: "disabled" };
const bin = new URL("../../cli/bin.ts", import.meta.url).pathname;
function run(...args: string[]) {
  return Bun.spawnSync([process.execPath, bin, "memory", ...args], { env });
}
function brief(project = "MIGRATION") {
  const r = run("context", "--project", project, "--brief", "--json");
  expect(r.exitCode).toBe(0);
  return JSON.parse(r.stdout.toString()) as {
    now: { kind: string; ref: string; excerpt: string }[];
    saved: { ref: string; excerpt: string }[];
    review: { ref: string; status: string; relatedRef?: string }[];
  };
}
let db: Database;
let chosen: number, stale: number, conflictA: number, conflictB: number;

beforeAll(() => {
  expect(run("context", "--project", "migration", "--brief").exitCode).toBe(0);
  db = new Database(path);
  const put = (content: string, project: string | null = "migration") => Number(db.run(
    "INSERT INTO memories (project_scope,content,category) VALUES (?,?,'architecture')",
    [project, content],
  ).lastInsertRowid);
  const old = put("Discarded: copy only the main DB");
  chosen = put("Use a read-only VACUUM INTO snapshot.");
  db.run("UPDATE memories SET status='superseded',superseded_by=? WHERE id=?", [chosen, old]);
  stale = put("Old docs say use checkpoint mode");
  db.run("UPDATE memories SET stale_flagged_at=datetime('now') WHERE id=?", [stale]);
  conflictA = put("Unverified: batch window is 5");
  conflictB = put("Unverified: batch window is 20");
  db.run("INSERT INTO memory_relations (source_memory_id,target_memory_id,relationship_type) VALUES (?,?,'contradicts')",
    [conflictA, conflictB]);
  db.run("UPDATE memories SET importance=1 WHERE id=?", [stale]);
  const secret = put("DO NOT SHOW private");
  db.run("INSERT OR IGNORE INTO tags (name) VALUES ('private')");
  db.run("INSERT INTO memory_tags (memory_id,tag_id) SELECT ?, id FROM tags WHERE name='private'", [secret]);
  const hidden = put("DO NOT SHOW hidden");
  db.run("UPDATE memories SET hidden=1 WHERE id=?", [hidden]);
  const bound = put("DO NOT SHOW bound");
  db.run("UPDATE memories SET workspace_id='restricted-workspace' WHERE id=?", [bound]);
  put("DO NOT SHOW unrelated", "another-project");
  put("DO NOT SHOW global", null);
  db.run(`INSERT INTO context_items (project_name,type,content,created_at) VALUES
    ('migration','goal','Keep the existing destination','2026-12-01'),
    ('migration','progress','Outdated progress','2026-12-01'),
    ('migration','progress','wal-held-open passed; next: candidate-reopen','2026-12-02'),
    ('another-project','progress','DO NOT SHOW other progress','2026-12-03')`);
});
afterAll(() => { db?.close(); rmSync(dir, { recursive: true, force: true }); });

test("uses the latest context and explicit supersession, not revision guesses", () => {
  const r = brief();
  expect(r.now.map(v => v.kind)).toEqual(["goal", "progress"]);
  expect(r.now[1]?.excerpt).toBe("wal-held-open passed; next: candidate-reopen");
  expect(r.saved).toHaveLength(1);
  expect(r.saved[0]?.ref).toBe(`memory:${chosen}`);
  expect(JSON.stringify(r)).not.toContain("Discarded");
});

test("shows same-project contradictions as review only and hides their text", () => {
  const r = brief();
  expect(r.review).toHaveLength(2);
  expect(r.review).toContainEqual({ ref: `memory:${conflictA}`, status: "conflict", relatedRef: `memory:${conflictB}` });
  expect(JSON.stringify(r)).not.toContain("Unverified:");
});

test("shows a stale warning without treating the stale content as current", () => {
  db.run("UPDATE memories SET importance=5 WHERE id=?", [stale]);
  try {
    const r = brief();
    expect(r.review).toContainEqual({ ref: `memory:${stale}`, status: "stale" });
    expect(JSON.stringify(r)).not.toContain("checkpoint mode");
  } finally {
    db.run("UPDATE memories SET importance=1 WHERE id=?", [stale]);
  }
});

test("does not disclose private, hidden, foreign, global or workspace-bound rows", () => {
  expect(JSON.stringify(brief())).not.toContain("DO NOT SHOW");
  expect(brief("empty")).toMatchObject({ now: [], saved: [], review: [] });
});

test("bounds text and does not modify memory counters or change ordinary context", () => {
  const before = db.query("SELECT id,recall_count,last_used_at FROM memories ORDER BY id").all();
  const r = run("context", "--project", "migration", "--brief");
  expect(r.exitCode).toBe(0);
  expect(r.stdout.toString()).toContain("Project brief:");
  expect(db.query("SELECT id,recall_count,last_used_at FROM memories ORDER BY id").all()).toEqual(before);
  const legacy = run("context", "--project", "migration", "--json");
  expect(legacy.exitCode).toBe(0);
  expect(JSON.parse(legacy.stdout.toString())).toHaveProperty("scoped");
  expect(run("recall", "--brief").exitCode).toBe(1);
});

test("clamps excerpts even for very long Unicode records", () => {
  db.run("INSERT INTO memories (project_scope, content, category) VALUES ('long',?, 'pattern')",
    ["🧪".repeat(600)]);
  const s = brief("long").saved[0]?.excerpt ?? "";
  expect(Array.from(s)).toHaveLength(220);
  expect(s.endsWith("…")).toBe(true);
});

test("scrubs legacy secrets from both context and memory before rendering", () => {
  const key = "AKIAIOSFODNN7EXAMPLE";
  db.run("INSERT INTO context_items (project_name,type,content) VALUES ('egress','goal',?)",
    [`Old goal contains ${key}`]);
  db.run("INSERT INTO memories (project_scope,category,content) VALUES ('egress','pattern',?)",
    [`Old memory contains ${key}`]);
  const out = JSON.stringify(brief("egress"));
  expect(out).not.toContain(key);
  expect(out.match(/REDACTED:aws-access-key/g)).toHaveLength(2);
});

test("a cross-project relationship does not disclose its peer", () => {
  const ours = db.run("INSERT INTO memories (project_scope,category,content) VALUES ('local','constraint','Local rule')").lastInsertRowid;
  const theirs = db.run("INSERT INTO memories (project_scope,category,content) VALUES ('foreign','constraint','Foreign rule')").lastInsertRowid;
  db.run("INSERT INTO memory_relations (source_memory_id,target_memory_id,relationship_type) VALUES (?,?,'contradicts')",
    [ours, theirs]);
  const r = brief("local");
  expect(r.saved.map(x => x.ref)).toEqual([`memory:${ours}`]);
  expect(r.review).toEqual([]);
});

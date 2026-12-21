import { Database } from "bun:sqlite";
import { test, expect } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { migrateDb } from "../shared-db.js";
import plugin from "../../../../plugins/antigravity/mcp_config.json" with { type: "json" };

const ltmEntry = join(import.meta.dir, "../cli/bin.ts");

test("Antigravity configuration connects to the CLI and exposes only eligible project memories", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "ltm-agy-"));
  const dbPath = join(tmp, "openltm memory.db");
  const db = new Database(dbPath);
  const client = new Client({ name: "ltm-agy-smoke", version: "0" });
  try {
    db.exec("PRAGMA journal_mode=WAL");
    await migrateDb(db);
    const insert = db.query(`
      INSERT INTO memories(content, project_scope, category, status, hidden, stale_flagged_at, workspace_id, agent_id)
      VALUES (?, ?, 'architecture', ?, ?, ?, ?, ?) RETURNING id
    `);
    const seed = (label: string, scope: string | null = "example",
      status = "active", hidden = 0, stale: string | null = null,
      workspace: string | null = null, agent: string | null = null) =>
      insert.get(`magnetometer ${label}`, scope, status, hidden, stale, workspace, agent) as { id: number };
    const visible = seed("calibration limit", "example");
    const privateRow = seed("private marker");
    db.exec("INSERT INTO tags(name) VALUES ('private')");
    db.query("INSERT INTO memory_tags(memory_id, tag_id) SELECT ?, id FROM tags WHERE name = 'private'").run(privateRow.id);
    seed("secret-other-project", "other");
    seed("global-marker", null);
    seed("hidden-marker", "example", "active", 1);
    seed("pending-marker", "example", "pending");
    seed("superseded-marker", "example", "superseded");
    seed("stale-marker", "example", "active", 0, "2026-12-18");
    seed("workspace-marker", "example", "active", 0, null, "work");
    seed("agent-marker", "example", "active", 0, null, null, "agent");
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    const mainBefore = readFileSync(dbPath);
    // Leave the writer open and this committed state in the WAL.
    const fromWal = seed("separate fixture", "example");
    const cfg = plugin.mcpServers.memory;
    expect(cfg.command).toBe("ltm");
    const args = cfg.args.map((arg) => arg
      .replace("${OPENLTM_PROJECT}", "example")
      .replace("${OPENLTM_DB_PATH}", dbPath));
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [ltmEntry, ...args],
      cwd: tmp,
      stderr: "pipe",
    }));
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(["recall"]);
    const result = await client.callTool({ name: "recall", arguments: { query: "magnetometer", limit: 5 } });
    expect(result.isError).not.toBe(true);
    const output = result.content as { text: string }[];
    const payload = JSON.parse(output[0]!.text) as { project: string; results: { source: string }[] };
    expect(payload.project).toBe("example");
    expect(payload.results.map((hit) => hit.source).sort()).toEqual([`memory:${visible.id}`, `memory:${fromWal.id}`].sort());
    const override = await client.callTool({
      name: "recall", arguments: { query: "magnetometer", project: "other", includePrivate: true },
    });
    expect(JSON.stringify(override)).not.toContain("secret-other-project");
    expect(JSON.stringify(override)).not.toContain("private marker");
    expect((await db.query("SELECT recall_count FROM memories WHERE id=?").get(visible.id))).toEqual({ recall_count: 0 });
    expect(readFileSync(dbPath)).toEqual(mainBefore);
  } finally {
    await client.close();
    db.close();
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("Antigravity CLI entry refuses blank scopes and never creates a missing database", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "ltm-agy-invalid-"));
  const dbPath = join(tmp, "missing.db");
  try {
    for (const project of ["", "${OPENLTM_PROJECT}", "example"]) {
      const result = Bun.spawnSync([process.execPath, ltmEntry, "mcp-recall", "--project", project, "--db", dbPath], { cwd: tmp });
      expect(result.exitCode).not.toBe(0);
      expect(result.stdout.toString()).toBe("");
      expect(existsSync(dbPath)).toBe(false);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

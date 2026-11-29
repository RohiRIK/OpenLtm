/**
 * getdb-swap.test.ts — getDb() must not close the cold-start handle when
 * initDb swaps in the migrated connection. Callers (recall(), the OpenCode
 * adapter) can still be holding that handle across an await.
 */
import { afterEach, describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, mkdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { configure, getDb, waitForInit, _setDbForTesting } from "../shared-db.js";

const CORE = join(import.meta.dir, "..", "index.ts");

let dir: string | undefined;

afterEach(() => {
  try { getDb().close(); } catch { /* may already be closed */ }
  _setDbForTesting(new Database(":memory:"));
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe("getDb cold-start handle", () => {
  it("leaves the temporary handle usable after initDb swaps in the migrated connection", async () => {
    dir = mkdtempSync(join(tmpdir(), "ltm-getdb-"));
    configure({ dbPath: join(dir, "ltm.db") });
    const cold = getDb();
    await waitForInit();
    const warm = getDb();
    expect(warm).not.toBe(cold);
    expect(cold.query("SELECT 1 AS n").get()).toEqual({ n: 1 });
    expect(warm.query("SELECT 1 AS n").get()).toEqual({ n: 1 });
  });

  it("recall() with a delayed embedding can keep using the handle taken before the swap", async () => {
    dir = mkdtempSync(join(tmpdir(), "ltm-recall-swap-"));
    const home = join(dir, "home");
    mkdirSync(home, { recursive: true });
    const dbPath = join(dir, "ltm.db");

    const stub = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(req) {
        const path = new URL(req.url).pathname;
        if (path === "/health") return new Response("ok");
        if (path === "/v1/embeddings" && req.method === "POST") {
          await Bun.sleep(300);
          return Response.json({
            object: "list",
            model: "stub",
            data: [{ object: "embedding", index: 0, embedding: Array(8).fill(0.1) }],
          });
        }
        return new Response("not found", { status: 404 });
      },
    });

    const env: Record<string, string | undefined> = {
      ...process.env,
      HOME: home,
      CLAUDE_CONFIG_DIR: join(home, ".claude"),
      LTM_DB_PATH: dbPath,
      LTM_DATA_DIR: dir,
      LTM_EMBED_PROVIDER: "llamacpp",
      LTM_LLAMA_CPP_URL: `http://127.0.0.1:${stub.port}`,
    };

    try {
      const seed = Bun.spawnSync(
        [
          process.execPath,
          "-e",
          `const c = await import(${JSON.stringify(CORE)});
           await c.waitForInit();
           c.learn({ content: "SQLite WAL mode lets hooks and the MCP server write concurrently.", category: "architecture", skipExport: true });`,
        ],
        { env },
      );
      if (seed.exitCode !== 0) {
        throw new Error(`seed failed: ${seed.stderr.toString()}`);
      }

      // Fresh process, already-migrated DB, no waitForInit(): recall() takes
      // the startup handle, awaits a 300ms embedding, then keeps querying.
      const child = Bun.spawn(
        [
          process.execPath,
          "-e",
          `const c = await import(${JSON.stringify(CORE)});
           try {
             const rows = await c.recall({ query: "sqlite wal" });
             process.stdout.write(JSON.stringify({ ok: true, n: rows.length }) + "\\n");
           } catch (e) {
             const err = e as { name?: string; message?: string };
             process.stdout.write(JSON.stringify({ ok: false, name: err?.name, message: String(err?.message ?? e) }) + "\\n");
             process.exit(1);
           }`,
        ],
        { env, stdout: "pipe", stderr: "pipe" },
      );
      const [exitCode, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      const line = stdout.trim().split("\n").pop() ?? "";
      let body: { ok?: boolean; name?: string; message?: string; n?: number } = {};
      try { body = JSON.parse(line); } catch { body = { ok: false, message: line || stderr }; }

      expect({ exitCode, stderr, body }).toEqual({
        exitCode: 0,
        stderr: "",
        body: expect.objectContaining({ ok: true }),
      });
      expect(body.message ?? "").not.toContain("closed database");
    } finally {
      stub.stop();
    }
  }, 20_000);
});

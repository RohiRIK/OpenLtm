/**
 * A llama.cpp server on another port with another model: the janitor must use
 * LTM_LLAMA_CPP_URL, and must not compute the same vectors again every run.
 */
import { afterEach, beforeEach, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "fs";
import { join } from "path";
import { embedMissingMemories } from "../../janitor/embeddings.js";
import { runPendingMigrations } from "../../migrations.js";
import { resetLlamaCppProbeForTesting } from "../../providers/llamacpp.js";
import { _setDbForTesting } from "../../shared-db.js";

const KEYS = ["LTM_EMBED_PROVIDER", "LTM_LLAMA_CPP_URL", "LTM_EMBED_MODEL"] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
let server: ReturnType<typeof Bun.serve>;
let embedCalls: number;

beforeEach(async () => {
  embedCalls = 0;
  server = Bun.serve({
    port: 0,
    fetch(req) {
      if (new URL(req.url).pathname === "/health") return Response.json({ status: "ok" });
      embedCalls++;
      return Response.json({ data: [{ index: 0, embedding: [0.6, 0.8, 0] }] });
    },
  });
  process.env["LTM_EMBED_PROVIDER"] = "llamacpp";
  process.env["LTM_LLAMA_CPP_URL"] = `http://127.0.0.1:${server.port}`;
  process.env["LTM_EMBED_MODEL"] = "small-model";
  resetLlamaCppProbeForTesting();
  const db = new Database(":memory:");
  db.exec(readFileSync(join(import.meta.dir, "..", "..", "schema.sql"), "utf-8"));
  await runPendingMigrations(db);
  db.run("INSERT INTO memories (content, category, importance, dedup_key) VALUES ('cedar ledger', 'pattern', 3, 'a'), ('amber folder', 'pattern', 3, 'b')");
  _setDbForTesting(db);
});

afterEach(() => {
  server.stop(true);
  resetLlamaCppProbeForTesting();
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

it("embeds through LTM_LLAMA_CPP_URL once, whatever the vector size", async () => {
  expect(await embedMissingMemories()).toBe(2);
  expect(await embedMissingMemories()).toBe(0);
  // The second run only checks that the server still returns the stored vectors.
  expect(embedCalls).toBe(3);
});

/** Same model name, different vectors: llama-server restarted with another --pooling. */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "fs";
import { join } from "path";
import { oldSetupStamp } from "../changedVectors.js";
import { embedRecord } from "../collections/embeddings.js";
import { _setEmbeddingProviderForTesting, backfill, blobToVec, getSimilarMemories } from "../embeddings.js";
import * as core from "../index.js";
import { embedMissingMemories } from "../janitor/embeddings.js";
import { runPendingMigrations } from "../migrations.js";
import { LlamaCppProvider, resetLlamaCppProbeForTesting } from "../providers/llamacpp.js";
import { semanticFloor } from "../recall/semanticFloor.js";
import { _setDbForTesting } from "../shared-db.js";

const KEYS = ["LTM_EMBED_PROVIDER", "LTM_LLAMA_CPP_URL", "LTM_EMBED_MODEL"] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const MEAN = [0.6, 0.8, 0], CLS = [0, 0.6, 0.8];
let server: ReturnType<typeof Bun.serve>;
let db: Database;
let answer: (text: string) => number[] | null;
let embedCalls: number;

beforeEach(async () => {
  embedCalls = 0;
  answer = () => MEAN;
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      if (new URL(req.url).pathname === "/health") return Response.json({ status: "ok" });
      embedCalls++;
      const embedding = answer(((await req.json()) as { input: string }).input);
      return embedding ? Response.json({ data: [{ embedding }] }) : new Response("busy", { status: 503 });
    },
  });
  const url = `http://127.0.0.1:${server.port}`;
  process.env["LTM_EMBED_PROVIDER"] = "llamacpp";
  process.env["LTM_LLAMA_CPP_URL"] = url;
  process.env["LTM_EMBED_MODEL"] = "small-model";
  resetLlamaCppProbeForTesting();
  _setEmbeddingProviderForTesting(new LlamaCppProvider({ baseUrl: url, model: "small-model" }));
  db = new Database(":memory:");
  db.exec(readFileSync(join(import.meta.dir, "..", "schema.sql"), "utf-8"));
  await runPendingMigrations(db);
  _setDbForTesting(db);
  const add = db.prepare("INSERT INTO memories (content, category, importance, dedup_key) VALUES (?, 'pattern', 3, ?)");
  for (const c of ["cedar ledger", "amber folder", "slate drawer", "olive binder"]) add.run(c, c);
});

afterEach(() => {
  server.stop(true);
  _setEmbeddingProviderForTesting(null);
  resetLlamaCppProbeForTesting();
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const stored = () => db.query<{ model: string; embedding: Buffer }, []>("SELECT model, embedding FROM memory_embeddings ORDER BY memory_id").all()
  .map((r) => ({ model: r.model, first: Math.round(blobToVec(r.embedding)[0]! * 10) / 10 }));
const all = (first: number, model = "small-model") => Array.from({ length: 4 }, () => ({ model, first }));

describe("vectors from another server setup", () => {
  for (const [name, run] of [["janitor", () => embedMissingMemories()], ["backfill", () => backfill(db)]] as const) {
    it(`${name}: rebuilds every vector once, then leaves them alone`, async () => {
      await run();
      expect(stored()).toEqual(all(0.6));
      answer = () => CLS;
      await run();
      expect(stored()).toEqual(all(0));
      embedCalls = 0;
      await run();
      expect(embedCalls).toBe(1);
    });
  }

  it("finds the change when newer memories already have new vectors", async () => {
    await embedMissingMemories();
    db.run("UPDATE memory_embeddings SET created_at = '2026-01-01 00:00:00' WHERE memory_id < 4");
    db.run("UPDATE memory_embeddings SET embedding = ? WHERE memory_id = 4", [Buffer.from(new Float32Array(CLS).buffer)]);
    answer = () => CLS;
    await embedMissingMemories();
    expect(stored()).toEqual(all(0));
  });

  it("keeps the vectors when only one memory's text was edited", async () => {
    await embedMissingMemories();
    db.run("UPDATE memories SET content = 'edited text' WHERE id = 1");
    answer = (text) => (text === "edited text" ? CLS : MEAN);
    expect(await embedMissingMemories()).toBe(0);
  });

  it("changes nothing while the server gives no vectors", async () => {
    await embedMissingMemories();
    answer = () => null;
    expect(await embedMissingMemories()).toBe(0);
    expect(stored()).toEqual(all(0.6));
  });

  it("finishes the rebuild on the next run when the server fails halfway", async () => {
    await embedMissingMemories();
    answer = (text) => (text === "olive binder" ? null : CLS);
    await embedMissingMemories();
    expect(stored().map((r) => r.model)).toEqual(["small-model", "small-model", "small-model", oldSetupStamp("small-model")]);
    answer = () => CLS;
    expect(await embedMissingMemories()).toBe(1);
    expect(stored()).toEqual(all(0));
  });

  it("janitor: rebuilds collection records too", async () => {
    core.defineCollection({ name: "hosts", description: "Machines", key_field: "host", fields: [{ name: "host", type: "string", required: true }] });
    const { record } = core.putRecord({ collection: "hosts", data: { host: "db1" } });
    await embedRecord(record.id, db);
    await embedMissingMemories();
    answer = () => CLS;
    await embedMissingMemories();
    const row = db.query<{ embedding: Buffer; embedding_model: string }, [number]>("SELECT embedding, embedding_model FROM records WHERE id = ?").get(record.id)!;
    expect(row.embedding_model).toBe("small-model");
    expect(blobToVec(row.embedding)[0]).toBe(0);
  });
});

describe("semanticFloor", () => {
  it("is lower for bge-m3 only, whatever the name looks like", () => {
    for (const m of ["bge-m3", "bge-m3:latest", "BAAI/bge-m3", "bge-m3-Q8_0.gguf"]) expect(semanticFloor(m)).toBe(0.4);
    for (const m of ["nomic-embed-text", "bge-small-en-v1.5", "bge-m30"]) expect(semanticFloor(m)).toBe(0.5);
  });

  it("decides what memory search returns", async () => {
    const at45 = [0.45, Math.sqrt(1 - 0.45 ** 2), 0];
    for (const [model, hits] of [["bge-m3", 4], ["small-model", 0]] as const) {
      db.run("DELETE FROM memory_embeddings");
      _setEmbeddingProviderForTesting(new LlamaCppProvider({ baseUrl: `http://127.0.0.1:${server.port}`, model }));
      const put = db.prepare("INSERT INTO memory_embeddings (memory_id, embedding, model, dim) VALUES (?, ?, ?, 3)");
      for (const id of [1, 2, 3, 4]) put.run(id, Buffer.from(new Float32Array(at45).buffer), model);
      answer = () => [1, 0, 0];
      expect((await getSimilarMemories("question")).length).toBe(hits);
    }
  });
});

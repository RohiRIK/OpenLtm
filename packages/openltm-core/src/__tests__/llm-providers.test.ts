/**
 * llm-providers — request shapes current models accept, one provider choice for
 * every LLM call, and fallback for models their vendor has shut down.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const dir = mkdtempSync(join(tmpdir(), "ltm-llm-"));
const ENV = ["LTM_DB_PATH", "LTM_LLM_PROVIDER", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "COHERE_API_KEY", "OPENROUTER_API_KEY"];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const prevFetch = globalThis.fetch;

let core: typeof import("../index.js");
let emb: typeof import("../embeddings.js");
let calls: Array<{ url: string; headers: Record<string, string>; body: any }> = [];
let reply: unknown;

const ANTHROPIC_REPLY = {
  content: [{ type: "thinking", thinking: "" }, { type: "text", text: "Supports" }],
  model: "m", usage: { input_tokens: 1, output_tokens: 1 },
};
const OPENAI_REPLY = { choices: [{ message: { content: "supports" } }], model: "m", usage: { prompt_tokens: 1, completion_tokens: 1 } };
const GEMINI_REPLY = { candidates: [{ content: { parts: [{ text: "hmm", thought: true }, { text: "supports" }] } }] };
const COHERE_REPLY = { message: { content: [{ type: "thinking" }, { type: "text", text: "supports" }] } };

beforeAll(async () => {
  process.env.LTM_DB_PATH = join(dir, "t.db");
  for (const k of ENV.slice(2)) process.env[k] = `key-${k}`;
  core = await import("../index.js");
  emb = await import("../embeddings.js");
  const { Database } = await import("bun:sqlite");
  const db = new Database(join(dir, "t.db"), { create: true });
  db.exec(await Bun.file(join(import.meta.dir, "..", "schema.sql")).text());
  await core.runPendingMigrations(db);
  core._setDbForTesting(db);
}, 30_000);

beforeEach(() => {
  calls = [];
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    calls.push({ url: String(url), headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body ?? "{}")) });
    return Response.json(reply);
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = prevFetch; });
afterAll(() => {
  for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  rmSync(dir, { recursive: true, force: true });
});

describe("LLM provider routing", () => {
  const cases: Array<[string, string, unknown]> = [
    ["anthropic", "https://api.anthropic.com/", ANTHROPIC_REPLY],
    ["openai", "https://api.openai.com/", OPENAI_REPLY],
    ["gemini", "https://generativelanguage.googleapis.com/", GEMINI_REPLY],
    ["cohere", "https://api.cohere.com/", COHERE_REPLY],
    ["openrouter", "https://openrouter.ai/", OPENAI_REPLY],
  ];
  it.each(cases)("%s classifies through its own host, with room to think", async (name, host, res) => {
    process.env.LTM_LLM_PROVIDER = name;
    reply = res;
    expect(await emb.classifyRelation("a", "b")).toBe("supports");
    expect(calls).toHaveLength(1);
    const { url, headers, body } = calls[0]!;
    expect(url.startsWith(host)).toBe(true);
    expect(url).not.toContain("key-");
    expect(JSON.stringify(headers)).toContain(`key-${name.toUpperCase()}_API_KEY`);
    const cap = body.max_tokens ?? body.max_completion_tokens ?? body.generationConfig?.maxOutputTokens;
    expect(cap).toBeGreaterThan(1024);
    if (name !== "cohere") expect(JSON.stringify(body)).not.toContain("temperature");
  });

  it("an unknown provider disables LLM calls instead of guessing a host", async () => {
    process.env.LTM_LLM_PROVIDER = "toString";
    expect(emb.getLlmConfig()).toBeNull();
    expect(await emb.classifyRelation("a", "b")).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe("Anthropic request", () => {
  const effortFor = async (model: string) => {
    await core.setSetting(core.SETTING_KEYS.ANTHROPIC_LLM_MODEL, model);
    reply = ANTHROPIC_REPLY;
    calls = [];
    await core.anthropicLLM.chat({ messages: [{ role: "user", content: "x" }] });
    return { model: calls[0]!.body.model, effort: calls[0]!.body.output_config?.effort };
  };
  it.each(["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5", "claude-opus-4-6", "claude-sonnet-4-6"])("%s gets low effort", async (m) => {
    expect(await effortFor(m)).toEqual({ model: m, effort: "low" });
  });
  it.each(["claude-haiku-4-5-20251001", "claude-sonnet-4-5-20250929", "claude-opus-4-1-20250805"])("%s gets no effort field", async (m) => {
    expect(await effortFor(m)).toEqual({ model: m, effort: undefined });
  });
  it("a saved model that was shut down falls back to the default", async () => {
    expect((await effortFor("claude-3-5-haiku-20241022")).model).toBe(core.SETTING_DEFAULTS[core.SETTING_KEYS.ANTHROPIC_LLM_MODEL]!);
  });
});

describe("Gemini embeddings", () => {
  it("the janitor replaces vectors from the shut-down model with 768-d ones", async () => {
    process.env.LTM_EMBED_PROVIDER = "gemini";
    try {
      const { getDb } = await import("../shared-db.js");
      const { embedMissingMemories } = await import("../janitor/embeddings.js");
      const db = getDb();
      db.run("INSERT INTO memories (id, content, category, importance, confidence, status, dedup_key) VALUES (900, 'old vector', 'gotcha', 3, 1, 'active', 'gem')");
      db.run("INSERT INTO memory_embeddings (memory_id, embedding, model, dim) VALUES (900, X'00', 'text-embedding-004', 768)");
      reply = { embeddings: [{ values: Array(768).fill(0.1) }] };
      expect(await embedMissingMemories()).toBe(1);
      expect(calls[0]!.body.requests[0].outputDimensionality).toBe(768);
      expect(db.query("SELECT model, dim FROM memory_embeddings WHERE memory_id = 900").get()).toEqual({ model: "gemini-embedding-2", dim: 768 });
    } finally { delete process.env.LTM_EMBED_PROVIDER; }
  });
});

describe("parseJsonOutput", () => {
  it("reads plain and fenced JSON", async () => {
    const { parseJsonOutput } = await import("../janitor/providers/utils.js");
    for (const raw of ['{"a":1}', '```json\n{"a":1}\n```', '```\n{"a":1}\n```\n']) expect(parseJsonOutput<{ a: number }>(raw)).toEqual({ a: 1 });
  });
});

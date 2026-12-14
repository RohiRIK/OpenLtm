import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadConfig } from "../config.js";

const envKeys = ["LTM_CONFIG_PATH", "LTM_EMBED_PROVIDER", "LTM_EMBED_MODEL", "LTM_LLAMA_CPP_URL", "OPENAI_API_KEY"] as const;

describe("embedding config precedence", () => {
  let dir: string;
  let file: string;
  let saved: Map<string, string | undefined>;
  beforeEach(() => {
    saved = new Map(envKeys.map((key) => [key, process.env[key]]));
    for (const key of envKeys) delete process.env[key];
    dir = mkdtempSync(join(tmpdir(), "openltm-embedding-config-"));
    file = join(dir, "config.json");
    process.env.LTM_CONFIG_PATH = file;
  });
  afterEach(() => {
    for (const [key, val] of saved) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
    rmSync(dir, { recursive: true, force: true });
  });

  for (const [label, contents] of [
    ["missing", undefined], ["empty", ""], ["invalid JSON", "{"],
    ["null", "null"], ["empty object", "{}"], ["non-object ltm", '{"ltm":1}'],
  ]) {
    test(`respects disabled with ${label} config`, async () => {
      if (contents !== undefined) writeFileSync(file, contents);
      process.env.LTM_EMBED_PROVIDER = " Disabled ";
      expect((await loadConfig()).embeddings.provider).toBe("disabled");
    });
  }

  test("uses local llama.cpp defaults without a provider choice", async () => {
    expect((await loadConfig()).embeddings).toEqual({
      provider: "llamacpp", confidenceThreshold: 0.6,
      apiKey: undefined, model: undefined, baseUrl: undefined,
    });
  });

  test("uses environment model and URL without a file", async () => {
    process.env.LTM_EMBED_MODEL = "example-embedding";
    process.env.LTM_LLAMA_CPP_URL = "http://127.0.0.1:18080";
    expect((await loadConfig()).embeddings).toMatchObject({
      provider: "llamacpp", model: "example-embedding", baseUrl: "http://127.0.0.1:18080",
    });
  });

  test("resolves opt-in provider credentials without requiring a file", async () => {
    process.env.LTM_EMBED_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "test-value-not-a-credential";
    expect((await loadConfig()).embeddings).toMatchObject({
      provider: "openai", apiKey: "test-value-not-a-credential",
    });
  });

  test("retains file settings and ignores an unknown environment provider", async () => {
    writeFileSync(file, JSON.stringify({
      ltm: { injectTopN: 9 },
      embeddings: { provider: "ollama", model: "configured-embedding", confidenceThreshold: 0.75 },
    }));
    process.env.LTM_EMBED_PROVIDER = "unknown";
    const config = await loadConfig();
    expect(config.ltm.injectTopN).toBe(9);
    expect(config.embeddings).toMatchObject({
      provider: "ollama", model: "configured-embedding", confidenceThreshold: 0.75,
    });
    process.env.LTM_EMBED_PROVIDER = "disabled";
    expect((await loadConfig()).embeddings.provider).toBe("disabled");
  });
});

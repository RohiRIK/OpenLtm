import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { getMigrationFiles } from "../../migrations.js";

const bin = fileURLToPath(new URL("../../cli/bin.ts", import.meta.url));
const sampleKey = "example-value-not-a-real-provider-key";
const endpoint = "http://127.0.0.1:9";

describe("ltm doctor runtime details", () => {
  let dir: string;
  let databasePath: string;
  let configPath: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "ltm-doctor-cli-"));
    databasePath = join(dir, "memory store.sqlite");
    configPath = join(dir, "config.json");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function doctor(args: string[], provider: "disabled" | "openai" = "disabled") {
    return Bun.spawnSync([process.execPath, bin, "doctor", ...args], {
      env: {
        ...process.env, LTM_DB_PATH: databasePath, LTM_DATA_DIR: dir,
        LTM_CONFIG_PATH: configPath, LTM_EMBED_PROVIDER: provider,
        LTM_LLM_PROVIDER: "disabled",
      },
      stdout: "pipe",
      stderr: "pipe",
    });
  }

  test("reports the actual DB path, applied schema and disabled provider as JSON", async () => {
    const r = doctor(["--json"]);
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(r.stdout.toString());
    expect(parsed.ok).toBe(true);
    expect(parsed.checks.some((check: { id: string }) => check.id === "sqlite")).toBe(true);
    expect(statSync(databasePath).size).toBeGreaterThan(0);
    // A fresh database applies all shipped migrations. Compare to the source
    // of truth without reopening the WAL with the test runner's SQLite build.
    const version = Math.max(...(await getMigrationFiles()).map((migration) => migration.version));
    expect(version).toBeGreaterThan(0);
    expect(parsed.runtime).toEqual({ databasePath, schemaVersion: version, embeddingProvider: "disabled" });
  });

  test("names the selected provider without printing its key or endpoint", () => {
    writeFileSync(configPath, JSON.stringify({ embeddings: { provider: "disabled", apiKey: sampleKey, baseUrl: endpoint } }));
    const r = doctor([], "openai");
    expect(r.exitCode).toBe(0);
    const out = r.stdout.toString();
    const combined = out + r.stderr.toString();
    expect(out).toContain(JSON.stringify(databasePath));
    expect(out).toContain("Embedding provider: openai (not probed)");
    expect(out).toContain("Database is healthy.");
    expect(combined).not.toContain(sampleKey);
    expect(combined).not.toContain(endpoint);
  });

  test("keeps repair JSON fields and includes the same runtime details", () => {
    const r = doctor(["--fix", "--json"]);
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(r.stdout.toString());
    expect(parsed.before.ok).toBe(true);
    expect(parsed.after.ok).toBe(true);
    expect(parsed.applied).toEqual([]);
    expect(parsed.runtime.databasePath).toBe(databasePath);
    expect(parsed.runtime.embeddingProvider).toBe("disabled");
  });
});

#!/usr/bin/env bun
/**
 * qa/ui-smoke.ts — the graph UI in a real Chromium: starts the API server
 * (:7331) on a seeded sandbox DB and lets Playwright start the built Next UI
 * (:7332). Never touches the real ~/.claude. Build graph-app first; ports
 * 7331/7332 must be free.
 *
 * Usage (repo root): bun run scripts/qa/ui-smoke.ts [playwright args, e.g. a spec filter]
 * Uses PLAYWRIGHT_CHROMIUM (default /opt/pw-browsers/chromium if present).
 */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const ROOT = join(import.meta.dir, "..", "..");
const graphApp = join(ROOT, "graph-app");
if (!existsSync(join(graphApp, ".next", "BUILD_ID"))) {
  throw new Error("Graph production build is missing; run bun run build in graph-app first.");
}
const listener = Bun.listen({ hostname: "127.0.0.1", port: 7331, socket: { data() {} } });
listener.stop(true);
const T = mkdtempSync(join(tmpdir(), "ltm-ui-smoke-"));
const env: Record<string, string> = {
  ...(process.env as Record<string, string>),
  HOME: T, CLAUDE_CONFIG_DIR: join(T, ".claude"), LTM_DB_PATH: join(T, "openltm.db"),
  CLAUDE_PLUGIN_DATA: T, LTM_DATA_DIR: T,
  LTM_CONFIG_PATH: join(T, "config.json"), LTM_EMBED_PROVIDER: "disabled", LTM_LLM_PROVIDER: "disabled",
  XDG_CONFIG_HOME: join(T, ".config"), NEXT_TELEMETRY_DISABLED: "1", LTM_GRAPH_SMOKE: "1",
  // The normal Playwright browser cache follows HOME, which is isolated here.
  PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH ?? "0",
};
const chromium = process.env.PLAYWRIGHT_CHROMIUM ?? (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : "");

writeFileSync(env.LTM_CONFIG_PATH!, '{"embeddings":{"provider":"disabled"}}');

// Seed a few memories so the UI has something to render.
const seed = Bun.spawnSync([process.execPath, "-e", `
  const c = await import("@rohirik/openltm-core"); await c.waitForInit();
  for (const [content, category, project] of [
    ["UI smoke: graph renders memories as nodes", "pattern", "ui-smoke"],
    ["UI smoke: settings never show raw API keys", "constraint", "ui-smoke"],
    ["UI smoke: prefer bun over npm", "preference", null],
  ]) c.learn({ content, category, importance: 4, project_scope: project ?? undefined, skipExport: true });`], { env, cwd: ROOT });
if (seed.exitCode !== 0) {
  rmSync(T, { recursive: true, force: true });
  throw new Error("Failed to seed the sandbox DB\n" + seed.stderr.toString());
}

const api = Bun.spawn([process.execPath, "run", join(ROOT, "src", "graph-server.ts")], { env, cwd: ROOT, stdout: "inherit", stderr: "inherit" });
let code = 1;
try {
  let ready = false;
  for (let i = 0; i < 40 && api.exitCode === null; i++) {
    ready = await fetch("http://127.0.0.1:7331/api/stats", { signal: AbortSignal.timeout(500) }).then(
      async (r) => { await r.body?.cancel(); return r.ok; },
      () => false,
    );
    if (ready) break;
    await Bun.sleep(250);
  }
  if (!ready) throw new Error("The isolated Graph API did not become ready.");
  const pw = Bun.spawn([join(graphApp, "node_modules", ".bin", "playwright"), "test", "--reporter=line", "--retries=0", "--workers=1", ...process.argv.slice(2)], {
    cwd: graphApp,
    env: { ...env, ...(chromium ? { PLAYWRIGHT_CHROMIUM: chromium } : {}) },
    stdout: "inherit", stderr: "inherit",
  });
  code = await pw.exited;
} finally {
  api.kill("SIGTERM");
  await api.exited;
  rmSync(T, { recursive: true, force: true });
}
console.log(code === 0 ? "\nAll UI smoke checks passed." : `\nUI smoke failed (playwright exit ${code}).`);
process.exit(code);

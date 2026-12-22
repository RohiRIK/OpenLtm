#!/usr/bin/env bun
/**
 * pluginDoctor.ts — Unified LTM plugin health check.
 * Checks every aspect of the plugin and outputs a pass/fail report.
 *
 * Usage: bun "${CLAUDE_PLUGIN_ROOT}/hooks/lib/pluginDoctor.ts"
 */

import { existsSync, readFileSync, readdirSync, statSync, accessSync, openSync, readSync, closeSync, constants } from "fs";
import { join, basename } from "path";
import { homedir } from "os";
import { spawnSync } from "child_process";
import { Database } from "bun:sqlite";
import { damagedDbAdvice, isDamagedDbError } from "../../packages/openltm-core/src/backup.js";
import { openQueryOnly } from "../../packages/openltm-core/src/sql.js";
import { getDbPath, CLAUDE_DIR } from "./resolveProject.js";
import { getMigrationFiles, findChecksumMismatches, loadConfig, loadProvider, llamaCppBaseUrl, checkIntegrity } from "@rohirik/openltm-core";

const HOME = homedir();
// Keep in sync with the candidate list in hooks/bin/run-hook.sh
const BUN_CANDIDATES = [
  "/opt/homebrew/bin/bun",
  "/usr/local/bin/bun",
  `${HOME}/.bun/bin/bun`,
  `${HOME}/.volta/bin/bun`,
  `${HOME}/.asdf/shims/bun`,
];
const RESOLVED_BUN = BUN_CANDIDATES.find(p => existsSync(p));

// Resolve plugin root: env var → derive from this file's location (hooks/lib/ → ../../)
const PLUGIN_ROOT = process.env.CLAUDE_PLUGIN_ROOT ?? join(import.meta.dir, "..", "..");

let passed = 0;
let failed = 0;
let warned = 0;

function ok(desc: string): void {
  console.log(`  ✅  ${desc}`);
  passed++;
}

function fail(desc: string, fix: string): void {
  console.log(`  ❌  ${desc}`);
  console.log(`       → ${fix}`);
  failed++;
}

function warn(desc: string, fix: string): void {
  console.log(`  🟡  ${desc}`);
  console.log(`       → ${fix}`);
  warned++;
}

function section(title: string): void {
  console.log(`\n## ${title}`);
}

function checkManifest(): void {
  section("Plugin Manifest");

  const pkgPath = join(PLUGIN_ROOT, "package.json");
  const pluginPath = join(PLUGIN_ROOT, ".claude-plugin", "plugin.json");

  let pkgVersion: string | undefined;
  let pluginJson: Record<string, unknown> = {};

  try {
    pkgVersion = JSON.parse(readFileSync(pkgPath, "utf-8")).version as string;
  } catch {
    fail("package.json readable", `Check ${pkgPath} exists`);
    return;
  }

  try {
    pluginJson = JSON.parse(readFileSync(pluginPath, "utf-8"));
  } catch {
    fail("plugin.json readable", `Check ${pluginPath} exists`);
    return;
  }

  const pluginVersion = pluginJson.version as string | undefined;
  if (pkgVersion === pluginVersion) {
    ok(`Version consistent: ${pkgVersion}`);
  } else {
    fail(
      `Version mismatch: package.json=${pkgVersion}, plugin.json=${pluginVersion}`,
      "Bump both files to the same version"
    );
  }

  // AC-9: plugin system auto-discovers hooks.json — declaring it in plugin.json causes
  // duplicate validation error on /reload-plugins
  if ("hooks" in pluginJson) {
    fail(
      'plugin.json contains "hooks" field',
      'Remove it — plugin system auto-discovers hooks.json; causes duplicate validation error on /reload-plugins'
    );
  } else {
    ok('plugin.json has no "hooks" field (correct)');
  }

  if ("agents" in pluginJson) {
    // Validate before checking paths: coercion can make null, numbers or nested
    // arrays look valid when a similarly named file happens to exist.
    const agents = pluginJson.agents;
    const isPath = (value: unknown): value is string =>
      typeof value === "string" && value.trim().length > 0;
    const agentPaths = typeof agents === "string" ? [agents] : agents;
    if (!Array.isArray(agentPaths) || !agentPaths.every(isPath)) {
      fail(
        'plugin.json "agents" must be a non-empty path string or an array of non-empty path strings',
        'Use a directory path or an array of agent file paths; do not use null or other types'
      );
      return;
    }
    const missing = agentPaths.filter(p => !existsSync(p.startsWith("/") ? p : join(PLUGIN_ROOT, p)));
    if (missing.length > 0) {
      fail(
        `plugin.json "agents" points to missing paths: ${missing.join(", ")}`,
        'Remove them from "agents" or restore the files'
      );
    } else {
      ok(`plugin.json "agents" entries all exist`);
    }
  }
}

function checkBun(): void {
  section("Bun Runtime");

  // AC-2a: wrapper script exists and is executable
  const wrapperPath = join(PLUGIN_ROOT, "hooks", "bin", "run-hook.sh");
  try {
    accessSync(wrapperPath, constants.X_OK);
    ok("hooks/bin/run-hook.sh exists and is executable");
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      fail("hooks/bin/run-hook.sh not found", `Expected at ${wrapperPath} — re-install plugin`);
    } else {
      fail("hooks/bin/run-hook.sh is not executable", `Run: chmod +x "${wrapperPath}"`);
    }
  }

  // AC-2b: bun discoverable via well-known locations
  if (RESOLVED_BUN) {
    ok(`bun found at ${RESOLVED_BUN}`);
  } else {
    warn(
      "bun not found in well-known locations — wrapper will fall back to shell profile sourcing",
      `Install bun: https://bun.sh — or add it to one of: ${BUN_CANDIDATES.join(", ")}`
    );
  }
}

async function checkDatabase(): Promise<void> {
  section("Database");

  const dbPath = getDbPath();

  if (!existsSync(dbPath)) {
    fail(`openltm.db not found at ${dbPath}`, "Start a Claude Code session (the MCP server creates it) or run /openltm:admin migrate up");
    return;
  }
  ok(`openltm.db exists at ${dbPath}`);

  let db: InstanceType<typeof Database> | undefined;
  try {
    db = openQueryOnly(dbPath);
  } catch (e) {
    fail("openltm.db is valid SQLite", `Database may be corrupted: ${e}`);
    return;
  }

  try {
    const row = db.query("SELECT count(*) as n FROM memories").get() as { n: number };
    ok(`memories table valid (${row.n} rows)`);
  } catch {
    fail("memories table exists", "Run /openltm:admin migrate up to apply schema");
  }

  try {
    const applied = (db.query(
      "SELECT count(*) as n FROM _schema_version"
    ).get() as { n: number }).n;
    const files = await getMigrationFiles();
    const total = files.length;
    if (applied < total) {
      fail(`Migrations: ${applied}/${total} applied`, "Run /openltm:admin migrate up to apply pending migrations");
    } else {
      ok(`Migrations: ${applied}/${total} applied`);
    }
    try {
      const mismatches = findChecksumMismatches(db, files);
      if (mismatches.length === 0) {
        ok("Migration checksums match");
      } else {
        fail(
          `Migration checksum mismatch: ${mismatches.map(m => `v${m.version} (${m.name})`).join(", ")}`,
          "Run /openltm:admin migrate --accept-checksums (backs up the DB, then re-records the checksums; no data changes)"
        );
      }
    } catch (e) {
      fail("Every applied migration has a file", (e as Error).message);
    }
  } catch {
    warn("Could not read _schema_version table", "Run /openltm:admin migrate up to ensure schema is up to date");
  } finally {
    db?.close();
  }
}

/**
 * Index and row-level integrity (same checks as `ltm doctor`). Read-only: the
 * FTS integrity-check command needs a writable handle but writes nothing.
 */
async function checkDatabaseIntegrity(): Promise<void> {
  section("Database integrity");
  const dbPath = getDbPath();
  if (!existsSync(dbPath)) return;
  let db: InstanceType<typeof Database> | undefined;
  try {
    db = new Database(dbPath);
    let model: string | null = null;
    try {
      const cfg = await loadConfig();
      const provider = await loadProvider(cfg.embeddings);
      model = provider.name === "disabled" ? null : provider.model;
    } catch { /* no provider: skip the model check */ }
    const report = checkIntegrity(db, { activeModel: model });
    for (const c of report.checks) {
      if (c.ok) ok(c.message);
      else if (c.fix) fail(c.message, `Run: bunx @rohirik/openltm-core doctor --fix (backs up first; ${c.fix})`);
      else warn(c.message, "See docs/09-troubleshooting.md");
    }
  } catch (e) {
    if (isDamagedDbError(e)) fail("The memory database is damaged", damagedDbAdvice(dbPath));
    else warn("Could not run the integrity checks", String(e));
  } finally {
    db?.close();
  }
}

const EMBEDDINGS_GUIDE = "docs/15-local-embeddings.md";

/**
 * Is semantic recall actually on? Without a reachable provider recall silently
 * stays on full-text search, so this is the check that tells the user why
 * "search by meaning" finds nothing. Only a fixed probe string is embedded.
 */
async function checkEmbeddings(): Promise<void> {
  section("Embeddings (semantic recall)");

  let embeddings: Awaited<ReturnType<typeof loadConfig>>["embeddings"];
  let provider: Awaited<ReturnType<typeof loadProvider>>;
  try {
    embeddings = (await loadConfig()).embeddings;
    provider = await loadProvider(embeddings);
  } catch (e) {
    warn("Could not load the embedding configuration", `Check config.json: ${(e as Error).message}`);
    return;
  }

  if (provider.name === "disabled") {
    warn("Embeddings are disabled: recall uses full-text search only", `Optional. For search by meaning, run a local llama.cpp server (${EMBEDDINGS_GUIDE})`);
    return;
  }

  const where = provider.name === "llamacpp" ? ` at ${llamaCppBaseUrl(embeddings)}` : "";
  if (!(await provider.available())) {
    warn(
      `${provider.name} embedding server not reachable${where}: recall uses full-text search only`,
      provider.name === "llamacpp"
        ? `llama-server -m bge-m3.gguf --embeddings --pooling mean --port 8080 (${EMBEDDINGS_GUIDE})`
        : `Check the ${provider.name} provider settings (docs/04-configuration.md#embeddings)`,
    );
    return;
  }

  const vector = await provider.generate("openltm doctor probe");
  if (!vector) {
    fail(
      `${provider.name}${where} is up but returned no embedding for model "${provider.model}"`,
      provider.name === "llamacpp"
        ? `Start llama-server with --embeddings and an embedding model such as bge-m3 (${EMBEDDINGS_GUIDE})`
        : `Check the model name and API key (docs/04-configuration.md#embeddings)`,
    );
    return;
  }
  ok(`${provider.name}${where} returns ${vector.length}-d vectors (model ${provider.model})`);

  const dbPath = getDbPath();
  if (!existsSync(dbPath)) return;
  let db: InstanceType<typeof Database> | undefined;
  try {
    db = openQueryOnly(dbPath);
    const { total, embedded } = db.query(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN id IN (SELECT memory_id FROM memory_embeddings WHERE model = ?) THEN 1 ELSE 0 END) AS embedded
         FROM memories WHERE status = 'active'`,
    ).get(provider.model) as { total: number; embedded: number | null };
    const done = embedded ?? 0;
    if (total === 0 || done === total) {
      ok(`Embedded memories: ${done}/${total}`);
    } else {
      warn(`Embedded memories: ${done}/${total} have a ${provider.model} vector`, "The janitor backfills the rest on its next run, or now: bunx @rohirik/openltm-core janitor run");
    }
  } catch {
    // An older schema without memory_embeddings: the Database section reports pending migrations.
  } finally {
    db?.close();
  }
}

function checkMcp(): void {
  section("MCP Registration");

  const pluginPath = join(PLUGIN_ROOT, ".claude-plugin", "plugin.json");
  try {
    const pluginJson = JSON.parse(readFileSync(pluginPath, "utf-8")) as Record<string, unknown>;
    const mcp = pluginJson.mcpServers as Record<string, unknown> | undefined;
    if (mcp?.memory) {
      ok("memory MCP server registered in plugin.json");
    } else {
      fail("memory MCP server not found in plugin.json mcpServers", "Re-install the plugin");
    }
  } catch {
    fail("plugin.json readable for MCP check", `Check ${pluginPath}`);
  }

  const claudeJson = join(HOME, ".claude.json");
  if (!existsSync(claudeJson)) {
    ok("~/.claude.json absent — no legacy MCP entry possible");
    return;
  }

  try {
    const claude = JSON.parse(readFileSync(claudeJson, "utf-8")) as Record<string, unknown>;
    const mcp = claude.mcpServers as Record<string, unknown> | undefined;
    if (mcp?.ltm) {
      fail(
        "Legacy ltm MCP entry found in ~/.claude.json",
        `Run: bun run ${join(PLUGIN_ROOT, "scripts/install-wiring.ts")} to remove it`
      );
    } else {
      ok("No legacy ltm MCP entry in ~/.claude.json");
    }
  } catch {
    warn("Could not parse ~/.claude.json", "Check JSON validity");
  }
}

type HookEntry = { matcher: string; hooks: Array<{ type: string; command: string }> };

function checkPluginHooks(): void {
  section("Plugin-Managed Hooks (hooks.json)");

  const hooksJsonPath = join(PLUGIN_ROOT, "hooks", "hooks.json");
  if (!existsSync(hooksJsonPath)) {
    fail("hooks/hooks.json not found", `Expected at ${hooksJsonPath}`);
    return;
  }

  let hooksConfig: { hooks?: Record<string, HookEntry[]> };
  try {
    hooksConfig = JSON.parse(readFileSync(hooksJsonPath, "utf-8"));
  } catch {
    fail("hooks/hooks.json parseable", "Check JSON validity");
    return;
  }

  if (!hooksConfig.hooks) {
    fail('hooks.json missing "hooks" key', "Malformed hooks.json structure");
    return;
  }

  const logPath = join(CLAUDE_DIR, "logs", "hooks.log");
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const errorsByHook = new Map<string, number>();

  if (existsSync(logPath)) {
    try {
      for (const line of readFileSync(logPath, "utf-8").split("\n")) {
        if (!line) continue;
        try {
          const entry = JSON.parse(line) as { ts: string; level: string; hook: string };
          if (entry.level === "error" && new Date(entry.ts).getTime() >= cutoff) {
            errorsByHook.set(entry.hook, (errorsByHook.get(entry.hook) ?? 0) + 1);
          }
        } catch { /* skip malformed lines */ }
      }
    } catch { /* skip unreadable log */ }
  }

  for (const [event, entries] of Object.entries(hooksConfig.hooks)) {
    for (const entry of entries) {
      for (const h of entry.hooks) {
        // Detect wrapper-style command: run-hook.sh <source.ts>
        const wrapperMatch = h.command.match(/run-hook\.sh"?\s+"?\$\{CLAUDE_PLUGIN_ROOT\}\/([^"]+\.ts)"?$/);
        // Legacy: direct bun invocation (pre-1.4.15)
        const legacyMatch = h.command.match(/^(\/[^\s]+\/bun)\s+run\s+\$\{CLAUDE_PLUGIN_ROOT\}\/(.+\.ts)$/);

        if (wrapperMatch) {
          // Wrapper handles bun discovery — just confirm wrapper exists (covered in AC-2)
          ok(`${event}: uses run-hook.sh wrapper (bun discovery handled)`);
        } else if (legacyMatch) {
          const bunBin = legacyMatch[1]!;
          if (!existsSync(bunBin)) {
            fail(`${event}: bun not found at ${bunBin}`, `Install bun at ${bunBin} or update hooks.json`);
          } else {
            ok(`${event}: bun path valid (${bunBin})`);
          }
        } else {
          warn(`${event}: unrecognised command format`, `Check hooks.json: ${h.command}`);
          continue;
        }

        const srcRel = wrapperMatch?.[1] ?? legacyMatch?.[2];
        if (!srcRel) continue;

        const fullPath = join(PLUGIN_ROOT, srcRel);
        if (!existsSync(fullPath)) {
          fail(`${event}: source file missing — ${srcRel}`, `Check ${fullPath}`);
        } else {
          ok(`${event}: source file exists — ${srcRel}`);
        }

        const hookName = basename(srcRel, ".ts");
        const errCount = errorsByHook.get(hookName) ?? 0;
        if (errCount >= 3) {
          console.log(`  🔴  ${event}/${hookName}: ${errCount} errors in last 24h`);
          console.log(`       → Run: tail -50 ~/.claude/logs/hooks.log`);
          failed++;
        } else if (errCount > 0) {
          warn(`${event}/${hookName}: ${errCount} error(s) in last 24h`, "Run: tail -50 ~/.claude/logs/hooks.log");
        } else {
          ok(`${event}/${hookName}: no errors in last 24h`);
        }
      }
    }
  }
}

function checkSettingsHooks(): void {
  section("Settings.json Hooks");

  if (!RESOLVED_BUN) {
    console.log("  ⚠   bun not found — skipping settings.json hook check");
    return;
  }

  const doctorPath = join(PLUGIN_ROOT, "hooks", "lib", "hookDoctor.ts");
  if (!existsSync(doctorPath)) {
    warn("hookDoctor.ts not found", `Expected at ${doctorPath}`);
    return;
  }

  const result = spawnSync(RESOLVED_BUN!, [doctorPath], {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, CLAUDE_PLUGIN_ROOT: PLUGIN_ROOT },
  });

  const output = (result.stdout?.toString() ?? "").trim();
  if (output) {
    console.log(output);
  } else {
    console.log("  (no output from hookDoctor.ts)");
  }
}

function checkStaleExecutables(): void {
  section("Stale Hook Executables");

  const LTM_HOOK_DIRS = ["SessionStart", "UpdateContext", "EvaluateSession", "PreCompact"];

  for (const name of LTM_HOOK_DIRS) {
    const dir = join(CLAUDE_DIR, "hooks", name);
    if (!existsSync(dir)) {
      ok(`~/.claude/hooks/${name}/ — clean (absent)`);
      continue;
    }

    let files: string[];
    try {
      files = readdirSync(dir);
    } catch {
      warn(`~/.claude/hooks/${name}/ — could not read directory`, `Check permissions: ls -la "${dir}"`);
      continue;
    }

    let staleFound = false;
    for (const file of files) {
      if (!file.endsWith(".ts") && !file.endsWith(".bundle.mjs")) continue;
      const filePath = join(dir, file);
      try {
        const stat = statSync(filePath);
        if (!(stat.mode & 0o111)) continue;

        // Read only the first 32 bytes to check shebang — avoid loading large .bundle.mjs files
        const buf = Buffer.allocUnsafe(32);
        const fd = openSync(filePath, "r");
        readSync(fd, buf, 0, 32, 0);
        closeSync(fd);
        if (buf.toString("utf-8").includes("bun")) {
          fail(
            `Stale executable: ~/.claude/hooks/${name}/${file}`,
            `Will cause exit 127. Delete: rm "${filePath}"`
          );
          staleFound = true;
        }
      } catch { /* skip unreadable files */ }
    }

    if (!staleFound) {
      ok(`~/.claude/hooks/${name}/ — clean`);
    }
  }
}

function checkMarketplace(): void {
  section("Marketplace Source");

  const knownPath = join(CLAUDE_DIR, "plugins", "known_marketplaces.json");
  if (!existsSync(knownPath)) {
    warn("known_marketplaces.json not found", "Only present in marketplace installs — skip if dev install");
    return;
  }

  try {
    const marketplaces = JSON.parse(readFileSync(knownPath, "utf-8")) as Record<string, unknown>;
    const ltm = marketplaces.ltm as { source?: { source?: string } } | undefined;
    if (!ltm) {
      warn("ltm entry not found in known_marketplaces.json", "Re-install plugin from marketplace");
      return;
    }
    const src = ltm.source?.source;
    if (src === "github") {
      ok('ltm marketplace source is "github" (API-based update checks enabled)');
    } else if (src === "git") {
      warn(
        'ltm marketplace source is "git" — update checks require manual git pull',
        "postinstall patches this automatically; or run: bun run scripts/install-wiring.ts"
      );
    } else {
      warn(`ltm marketplace source is "${src ?? "unknown"}"`, 'Expected "github" for API-based update checks');
    }
  } catch {
    warn("Could not parse known_marketplaces.json", "Check JSON validity");
  }
}

function printSummary(): void {
  console.log("\n" + "─".repeat(60));
  const total = passed + failed + warned;
  console.log(`${passed} checks passed, ${failed} failed, ${warned} warnings  (${total} total)`);
  if (failed > 0) {
    console.log("Overall: 🔴 Plugin has issues that need attention");
  } else if (warned > 0) {
    console.log("Overall: 🟡 Plugin is functional but has warnings");
  } else {
    console.log("Overall: 🟢 Plugin is healthy");
  }
}

console.log("# LTM Plugin Doctor\n");
console.log(`Plugin root: ${PLUGIN_ROOT}`);

checkManifest();
checkBun();
await checkDatabase();
await checkDatabaseIntegrity();
await checkEmbeddings();
checkMcp();
checkPluginHooks();
checkSettingsHooks();
checkStaleExecutables();
checkMarketplace();
printSummary();

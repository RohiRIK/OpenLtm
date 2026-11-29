/**
 * mcp-server.ts — Claude Code plugin entrypoint for the LTM MCP server.
 *
 * Thin wrapper: the full server (tools, resources, prompts) lives in
 * @rohirik/openltm-core/mcp so any MCP-capable host can run it via
 * `bunx @rohirik/openltm-core mcp-serve`. This wrapper injects the plugin's
 * config file (mcp.enabled flag + categorisation threshold) and the default
 * project for context tools called without `project` (the registry name the
 * hooks resolve for the server's cwd — Claude Code launches it in the project).
 *
 * The DB is resolved like the hooks': LTM_DB_PATH → $CLAUDE_PLUGIN_DATA/openltm.db
 * (see pluginEnv.ts for why plugin.json passes LTM_PLUGIN_DATA).
 *
 * IMPORTANT: Never use console.log() — STDIO transport uses stdout for protocol.
 */
import { join } from "path";
import { pathToFileURL } from "url";
import { normalizePluginEnv } from "./pluginEnv.js";
import { pluginRuntimeRoot, preparePluginRuntime } from "../scripts/plugin-runtime.js";
import { pluginDepsReady } from "../scripts/ensure-deps.js";

// Claude Code skips installing this plugin's packages (its bun.lock lists more
// than one workspace), so install them on first start. Claude Code waits 30s
// for the handshake; a slower install fails this start and the next one works.
normalizePluginEnv();
const root = join(import.meta.dir, "..");
const installNeeded = !pluginDepsReady(pluginRuntimeRoot(root));
const runtime = preparePluginRuntime(root, { waitMs: 25_000 });
if (!runtime) {
  process.stderr.write("[ltm-mcp] the plugin's packages are still installing; the server starts next session\n");
  process.exit(1);
}
if (installNeeded && !process.env["LTM_MCP_REEXEC"]) {
  // This process started before node_modules existed, and Bun keeps resolving
  // against the tree it saw at start: `@rohirik/openltm-core/mcp` still fails
  // with "Cannot find module" although the install is done. Hand over to a
  // fresh process, with the same stdio, so the first start answers the
  // handshake instead of dying until the next session.
  const child = Bun.spawn([process.execPath, ...process.execArgv, ...process.argv.slice(1)], {
    stdio: ["inherit", "inherit", "inherit"],
    env: { ...process.env, LTM_MCP_REEXEC: "1" },
  });
  for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"] as const) process.on(sig, () => child.kill(sig));
  process.exit(await child.exited);
}
delete process.env["LTM_MCP_REEXEC"];
if (runtime !== root) {
  process.env.CLAUDE_PLUGIN_ROOT = runtime;
  process.env.LTM_CODEX_RUNTIME = runtime;
  await import(pathToFileURL(join(runtime, "src", "mcp-server.ts")).href);
} else {

  // The environment is normalized before loading core and resolving its DB.
  const { startMcpServer } = await import("@rohirik/openltm-core/mcp");
  const { resolveProject } = await import("../hooks/lib/resolveProject.js");

  async function readConfig(): Promise<Record<string, unknown>> {
    try {
      const { readConfigSync } = await import("./config.js");
      return readConfigSync() as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  startMcpServer({
    async isEnabled() {
      const cfg = await readConfig();
      const mcp = cfg["mcp"] as { enabled?: boolean } | undefined;
      return mcp?.enabled !== false; // default true if not set
    },
    async categoriseThreshold() {
      const cfg = await readConfig();
      const embeddings = cfg["embeddings"] as { confidenceThreshold?: number } | undefined;
      return embeddings?.confidenceThreshold ?? 0.6;
    },
    defaultProject: () => resolveProject(process.cwd()).name,
  }).catch((err) => {
    process.stderr.write(`[ltm-mcp] Fatal: ${err}\n`);
    process.exit(1);
  });
}

/**
 * mcp-server.ts on a fresh plugin install: the plugin ships without
 * node_modules, so the first start installs the packages. Bun keeps resolving
 * against the tree it saw at start, so that same process could not import
 * `@rohirik/openltm-core/mcp` afterwards and died with "Cannot find module"
 * until the next session. The first start must hand over to a fresh process
 * and serve. Offline: the packages are file: stand-ins, the install is real.
 */
import { afterEach, describe, expect, it } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";

const REPO = join(import.meta.dir, "..", "..");
let dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function put(root: string, rel: string, body: string) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), body);
}

function freshPlugin(): { dir: string; root: string; data: string; env: Record<string, string> } {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "ltm-first-start-")));
  dirs.push(dir);
  const root = join(dir, "plugin");
  const data = join(dir, "data");
  for (const f of ["src/mcp-server.ts", "src/pluginEnv.ts", "scripts/plugin-runtime.ts", "scripts/ensure-deps.ts"]) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    cpSync(join(REPO, f), join(root, f));
  }
  put(root, "hooks/lib/resolveProject.ts", "export const resolveProject = () => ({ name: 'p' });");
  put(root, "src/config.ts", "export const readConfigSync = () => ({});");
  put(root, "core/package.json", '{"name":"@rohirik/openltm-core","version":"1.0.0","exports":{"./mcp":"./mcp.js"}}');
  put(root, "core/mcp.js", "export async function startMcpServer() { console.log('served'); }");
  put(root, "sdk/package.json", '{"name":"@modelcontextprotocol/sdk","version":"1.0.0"}');
  put(root, "zod/package.json", '{"name":"zod","version":"1.0.0"}');
  put(root, "package.json", JSON.stringify({
    name: "plugin", version: "1.0.0", type: "module",
    dependencies: { "@rohirik/openltm-core": "file:./core", "@modelcontextprotocol/sdk": "file:./sdk", zod: "file:./zod" },
  }));
  const env = { PATH: process.env.PATH ?? "", HOME: dir, CLAUDE_PLUGIN_ROOT: root, CLAUDE_PLUGIN_DATA: data, LTM_PLUGIN_DATA: data };
  // Ship a lockfile but no node_modules, like the plugin cache.
  expect(Bun.spawnSync([process.execPath, "install"], { cwd: root, env }).exitCode).toBe(0);
  rmSync(join(root, "node_modules"), { recursive: true, force: true });
  return { dir, root, data, env };
}

describe("src/mcp-server.ts first start", () => {
  it("installs the packages and serves in the same start, with no manual bun install", () => {
    const f = freshPlugin();
    const r = Bun.spawnSync([process.execPath, "run", join(f.root, "src", "mcp-server.ts")], { cwd: f.dir, env: f.env });
    expect(r.stderr.toString()).not.toContain("Cannot find module");
    expect(r.stdout.toString().trim()).toBe("served");
    expect(r.stderr.toString()).toContain("installing the plugin's packages");
    expect(r.exitCode).toBe(0);
    // A second start has nothing to install and serves directly.
    const again = Bun.spawnSync([process.execPath, "run", join(f.root, "src", "mcp-server.ts")], { cwd: f.dir, env: f.env });
    expect(again.stdout.toString().trim()).toBe("served");
    expect(again.stderr.toString()).not.toContain("installing");
  }, 60_000);
});

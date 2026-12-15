/** Register the OpenLTM plugin without replacing unrelated OpenCode configuration. */
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, type Stats } from "fs";
import { randomUUID } from "crypto";
import { dirname, join } from "path";
import os from "os";
import type { InstallResult } from "./types.js";
import { configHomeFor } from "./configHome.js";

const PLUGIN = "@rohirik/opencode-ltm";
const SCHEMA = "https://opencode.ai/config.json";

export function openCodeConfigDirs(homedir: string): string[] {
  const dirs = [join(configHomeFor(homedir), "opencode"), join(homedir, ".config", "opencode")];
  if (process.platform === "darwin") dirs.push(join(homedir, "Library", "Application Support", "opencode"));
  return [...new Set(dirs)];
}

function statIfPresent(path: string): Stats | undefined {
  try { return lstatSync(path); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
}

/** Do not read or execute the invoking user's binary while operating on another home. */
function detectedMajor(homedir: string): number | undefined {
  if (homedir !== os.homedir()) return undefined;
  const binary = Bun.which("opencode");
  if (!binary) return undefined;
  try {
    const result = Bun.spawnSync([binary, "--version"], { timeout: 3000, stderr: "ignore" });
    const major = result.exitCode === 0 ? /^(?:opencode[ \t]+)?v?(\d+)\.\d+\.\d+(?:[-+][^\s]+)?$/im.exec(result.stdout.toString().trim())?.[1] : undefined;
    return major === undefined ? undefined : Number(major);
  } catch { return undefined; }
}

function isOpenLtm(entry: unknown): boolean {
  const name = typeof entry === "object" && entry !== null && "package" in entry ? entry.package : entry;
  return typeof name === "string" && (name === PLUGIN || name.startsWith(PLUGIN + "@"));
}

function register(
  path: string,
  previous: string | undefined,
  config: Record<string, unknown>,
  mode: number,
): void {
  const next = JSON.stringify(config, null, 2) + "\n";
  mkdirSync(dirname(path), { recursive: true });
  if (previous === undefined) {
    writeFileSync(path, next, { encoding: "utf8", mode, flag: "wx" });
    return;
  }
  const temp = join(dirname(path), ".openltm-" + randomUUID() + ".tmp");
  try {
    writeFileSync(temp, next, { encoding: "utf8", mode, flag: "wx" });
    if (!lstatSync(path).isFile() || readFileSync(path, "utf8") !== previous) {
      throw new Error("configuration changed during setup; rerun the installer");
    }
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

export async function installOpenCode(opts: {
  homedir?: string;
  dryRun?: boolean;
  /** Host major override for an isolated harness. */
  hostMajor?: number;
}): Promise<InstallResult> {
  const home = opts.homedir ?? os.homedir();
  let configPath = join(openCodeConfigDirs(home)[0]!, "opencode.json");
  try {
    let stat: Stats | undefined;
    for (const dir of openCodeConfigDirs(home)) {
      const candidates = ["opencode.json", "opencode.jsonc"]
        .map((name) => { const path = join(dir, name); return { path, stat: statIfPresent(path) }; })
        .filter((candidate) => candidate.stat !== undefined);
      if (candidates.length > 1) throw new Error("both opencode.json and opencode.jsonc exist; register OpenLTM in the active config manually");
      if (candidates[0]) {
        ({ path: configPath, stat } = candidates[0]);
        break;
      }
    }

    let previous: string | undefined;
    let config: Record<string, unknown> = { $schema: SCHEMA };
    if (stat) {
      if (!stat.isFile()) throw new Error("configuration is not a regular file; register OpenLTM manually");
      previous = readFileSync(configPath, "utf8");
      let parsed: unknown;
      try { parsed = JSON.parse(previous); } catch {
        throw new Error("existing configuration is not plain JSON; repair it or register OpenLTM manually without removing comments");
      }
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("configuration must contain a JSON object");
      }
      config = parsed as Record<string, unknown>;
    }
    const major = opts.hostMajor ?? detectedMajor(home)
      ?? (Object.hasOwn(config, "plugin") && !Object.hasOwn(config, "plugins") ? 1 : 2);
    const field = major < 2 ? "plugin" : "plugins";
    const entries = config[field] ?? (Object.hasOwn(config, field) ? null : []);
    if (!Array.isArray(entries)) throw new Error(field + " must be an array");
    if (entries.some(isOpenLtm)) {
      return { target: "opencode", status: "skipped", detail: "OpenLTM already registered in " + configPath };
    }
    const spec = PLUGIN + (major < 2 ? "@2.19.0" : "@latest");
    if (!opts.dryRun) register(configPath, previous, { ...config, [field]: [...entries, spec] }, stat === undefined ? 0o600 : stat.mode & 0o777);
    return {
      target: "opencode",
      status: "installed",
      detail: (opts.dryRun ? "would register " : "registered ") + spec + " in " + configPath + "; verify it loads after restarting OpenCode",
    };
  } catch (error) {
    return { target: "opencode", status: "error", detail: configPath + ": " + (error as Error).message };
  }
}

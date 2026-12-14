/**
 * paths.ts — Canonical path resolution for the LTM plugin.
 *
 * Priority chain for DB path:
 *  1. LTM_DB_PATH env var            → explicit override, always wins
 *  2. $CLAUDE_PLUGIN_DATA/openltm.db     → marketplace install (with auto-migrate from legacy)
 *  3. configOverride.dbPath           → injected by callers (used in tests, MCP server init)
 *     OR ltm.dbPath in the LTM config (getConfigPath(): LTM_CONFIG_PATH →
 *     <dataDir>/config.json → legacy ~/.claude/config.json)
 *  4. ~/.claude/memory/openltm.db        → dev / git-clone fallback
 */
import { Database } from "bun:sqlite";
import { chmodSync, closeSync, existsSync, fsyncSync, linkSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, statSync } from "fs";
import { dirname, join } from "path";
import { getConfigPath, getLegacyClaudeDir } from "@rohirik/openltm-core";

export const CLAUDE_DIR = getLegacyClaudeDir();

export interface DbPathOptions {
  /** Injected dbPath (e.g. from config.json read by caller, or test fixtures). */
  dbPath?: string;
  /** Skip legacy snapshot auto-migration (used in unit tests to avoid FS side effects). */
  skipAutoMigrate?: boolean;
}

/**
 * Publish a complete SQLite snapshot, including committed pages still in WAL.
 * Use a read-only source connection and a private staging directory on the
 * destination filesystem. A successful link publishes the whole file at once
 * without replacing a target created by another host in the meantime.
 */
function snapshotLegacyDb(source: string, target: string): void {
  const sourceStat = statSync(source);
  if (!sourceStat.isFile()) throw new Error("OpenLTM legacy database is not a regular file: " + source);
  const parent = dirname(target);
  mkdirSync(parent, { recursive: true });
  const staging = mkdtempSync(join(parent, ".openltm-migrate-"));
  const snapshot = join(staging, "openltm.db");
  try {
    const db = new Database(source, { readonly: true, create: false });
    try {
      db.run("PRAGMA busy_timeout=2500");
      db.run("VACUUM INTO ?", [snapshot]);
    } finally {
      db.close();
    }
    chmodSync(snapshot, sourceStat.mode & 0o777);
    const fd = openSync(snapshot, "r");
    try { fsyncSync(fd); } finally { closeSync(fd); }
    try {
      linkSync(snapshot, target);
    } catch (error) {
      // Another migrator may have won. Never replace it or silently fall
      // through to a blank database after any other error.
      if ((error as NodeJS.ErrnoException).code !== "EEXIST" || !lstatSync(target).isFile()) throw error;
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

export function getDbPath(configOverride?: DbPathOptions): string {
  const claudeDir = getLegacyClaudeDir();

  // 1. Explicit env override always wins
  if (process.env.LTM_DB_PATH) return process.env.LTM_DB_PATH;

  // 2. Marketplace install — use plugin data dir, auto-migrate from legacy if needed
  if (process.env.CLAUDE_PLUGIN_DATA) {
    const targetDb = join(process.env.CLAUDE_PLUGIN_DATA, "openltm.db");
    const legacyDb = join(claudeDir, "memory", "openltm.db");
    if (!configOverride?.skipAutoMigrate && !existsSync(targetDb) && existsSync(legacyDb)) {
      snapshotLegacyDb(legacyDb, targetDb);
    }
    return targetDb;
  }

  // 3a. Injected override (test seam / caller-provided)
  if (configOverride?.dbPath) return configOverride.dbPath;

  // 3b. Read ltm.dbPath from the LTM config file
  const configPath = getConfigPath();
  if (existsSync(configPath)) {
    try {
      const config = JSON.parse(readFileSync(configPath, "utf-8"));
      if (config?.ltm?.dbPath) return config.ltm.dbPath;
    } catch {
      // Malformed config.json — fall through to legacy
    }
  }

  // 4. Legacy fallback
  return join(claudeDir, "memory", "openltm.db");
}


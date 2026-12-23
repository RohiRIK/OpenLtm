/**
 * backup.ts — routine backups of the memory database, and going back to one.
 *
 * A backup is the single file backupDb() writes next to the database
 * (`<db>.bak-<timestamp>`). Restoring never deletes anything: the database it
 * replaces is kept as `<db>.before-restore-<timestamp>`.
 */
import { Database } from "bun:sqlite";
import { copyFileSync, existsSync, lstatSync, readdirSync, renameSync, rmSync } from "fs";
import { basename, dirname, join, resolve } from "path";
import { acquireJanitorLock } from "./janitor/lock.js";
import { ensurePrivateDbFile } from "./lib/privateFiles.js";
import { backupDb, backupNamePattern, enforceRetention, getRetentionDefault } from "./migrations.js";
import { isSqliteBusy, openQueryOnly } from "./sql.js";

/** A new routine backup is taken once the newest one is this old. */
export const BACKUP_INTERVAL_MS = 24 * 60 * 60_000;

export interface BackupInfo {
  path: string;
  /** ISO timestamp taken from the file name. */
  createdAt: string;
  bytes: number;
}

/** Backups of `dbPath`, newest first. */
export function listBackups(dbPath: string): BackupInfo[] {
  const dir = dirname(dbPath);
  if (!existsSync(dir)) return [];
  const pattern = backupNamePattern(dbPath);
  const found: Array<BackupInfo & { suffix: number }> = [];
  for (const name of readdirSync(dir)) {
    const m = pattern.exec(name);
    if (!m) continue;
    const st = lstatSync(join(dir, name), { throwIfNoEntry: false });
    if (!st?.isFile()) continue;
    const createdAt = m[1]!.replace(/T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, "T$1:$2:$3.$4Z");
    found.push({ path: join(dir, name), createdAt, bytes: st.size, suffix: Number(m[2] ?? 0) });
  }
  return found
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.suffix - a.suffix)
    .map(({ suffix: _suffix, ...info }) => info);
}

/**
 * Back `db` up when the newest backup is a day old, then drop the oldest ones
 * beyond LTM_BACKUP_RETENTION (0 turns routine backups off). Old backups are
 * only dropped once the new one is written and passes a check, so a damaged
 * database never pushes out the good copies. Returns the new path, or null.
 */
export async function backupIfDue(db: Database, now: Date = new Date()): Promise<string | null> {
  const keep = getRetentionDefault();
  const dbPath = db.filename;
  if (keep === 0 || !dbPath || dbPath === ":memory:") return null;
  const newest = listBackups(dbPath)[0];
  if (newest && now.getTime() - Date.parse(newest.createdAt) < BACKUP_INTERVAL_MS) {
    // Setting up a new database leaves a backup with no memories in it; that
    // one must not put off the first real backup by a day.
    const stored = db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM memories").get()!.n;
    if (stored === 0 || inspectBackup(newest.path).memories !== 0) return null;
  }
  const path = await backupDb(now, db);
  if (!existsSync(path)) return null; // nothing stored yet
  const { problem } = inspectBackup(path);
  if (problem) {
    rmSync(path, { force: true });
    throw new Error(`the new backup is not usable (${problem}); older backups were kept`);
  }
  await enforceRetention(keep, { dbPath, currentBackupPath: path });
  return path;
}

/** Memory count of a backup, or why it cannot be restored. */
export function inspectBackup(path: string): { memories: number; problem?: undefined } | { memories?: undefined; problem: string } {
  let db: Database | null = null;
  try {
    db = openQueryOnly(path);
    const check = Object.values(db.query<Record<string, string>, []>("PRAGMA quick_check(1)").get() ?? {})[0];
    if (check !== "ok") return { problem: `SQLite check failed: ${check}` };
    return { memories: db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM memories").get()!.n };
  } catch (err) {
    return { problem: (err as Error).message };
  } finally {
    db?.close();
  }
}

export interface RestoreResult {
  restoredFrom: string;
  memories: number;
  /** Where the replaced database went; null when there was none. */
  previousDb: string | null;
}

/**
 * Replace the database with a backup. `source` is a file path or "latest"
 * (the newest backup that passes its check and has memories in it). Refuses while another process has
 * the database open: that process would keep writing to the replaced file.
 */
export function restoreBackup(dbPath: string, source: string, now: Date = new Date()): RestoreResult {
  let from: string;
  let memories: number;
  if (source === "latest") {
    const usable = listBackups(dbPath).map((b) => ({ path: b.path, ...inspectBackup(b.path) })).find((b) => (b.memories ?? 0) > 0);
    if (!usable) throw new Error(`no healthy backup with memories in it next to ${dbPath}`);
    from = usable.path;
    memories = usable.memories!;
  } else {
    from = existsSync(source) ? resolve(source) : join(dirname(dbPath), basename(source));
    if (!existsSync(from)) throw new Error(`no such backup: ${source}`);
    if (resolve(dbPath) === from) throw new Error("that is the database itself, not a backup");
    const info = inspectBackup(from);
    if (info.problem !== undefined) throw new Error(`${from} cannot be restored: ${info.problem}`);
    memories = info.memories;
  }

  // The migration lock keeps a starting process from upgrading the file mid-swap.
  const lock = acquireJanitorLock(dbPath, { lockPath: `${dbPath}.migrate.lock`, maxAgeMs: 10 * 60_000 });
  if (!lock.acquired) throw new Error("another process is upgrading this database; try again in a moment");
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const aside = `${dbPath}.before-restore-${stamp}`;
  const incoming = `${dbPath}.restoring-${process.pid}`;
  const moved: Array<[string, string]> = [];
  try {
    if (existsSync(dbPath)) assertNotInUse(dbPath);
    copyFileSync(from, incoming);
    ensurePrivateDbFile(incoming); // the copy takes the backup's mode
    for (const suffix of ["", "-wal", "-shm"]) {
      if (!existsSync(dbPath + suffix)) continue;
      renameSync(dbPath + suffix, aside + suffix);
      moved.push([dbPath + suffix, aside + suffix]);
    }
    renameSync(incoming, dbPath);
  } catch (err) {
    for (const [original, kept] of moved) if (!existsSync(original)) renameSync(kept, original);
    rmSync(incoming, { force: true });
    throw err;
  } finally {
    lock.release();
  }
  return { restoredFrom: from, memories, previousDb: moved.length > 0 ? aside : null };
}

/**
 * Leaving WAL mode needs to be the only connection, so SQLite itself answers
 * whether anyone else has the file open. It also folds the -wal file in, so
 * the database set aside is complete. A damaged file fails some other way,
 * which is no reason to refuse.
 */
function assertNotInUse(dbPath: string): void {
  let db: Database | null = null;
  try {
    db = new Database(dbPath, { readwrite: true, create: false });
    db.exec("PRAGMA busy_timeout=500;");
    db.query("PRAGMA journal_mode=DELETE").get();
  } catch (err) {
    if (isSqliteBusy(err)) {
      throw new Error("the database is open in another process. Close your agents (Claude Code, OpenCode, Pi, Hermes) and the graph server, then run this again");
    }
  } finally {
    db?.close();
  }
}

/** True for errors that mean the file itself is damaged, not busy or newer. */
export function isDamagedDbError(err: unknown): boolean {
  const text = `${(err as { code?: unknown })?.code ?? ""} ${(err as Error)?.message ?? err}`;
  return /SQLITE_(NOTADB|CORRUPT)|file is not a database|disk image is malformed/i.test(text);
}

/** What the owner should do about a damaged database: shell commands that name it, since a terminal may default to another path. */
export function damagedDbAdvice(dbPath: string): string {
  const quoted = `'${dbPath.replace(/'/g, `'\\''`)}'`;
  const run = `LTM_DB_PATH=${quoted} bunx @rohirik/openltm-core backup`;
  const n = listBackups(dbPath).length;
  if (n === 0) return `The memory database is damaged and has no backups next to it: ${dbPath}`;
  return `The memory database is damaged: ${dbPath}\n${n} backup(s) found. Close your agents, then run in a terminal:\n  ${run} restore latest\nThe damaged file is kept. See the backups first with: ${run} list`;
}

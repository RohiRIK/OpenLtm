/**
 * sql.ts — Shared SQL fragments and connection helpers. Dependency-free (only
 * bun:sqlite): hooks import it by relative path without loading core.
 */
import { Database } from "bun:sqlite";

/**
 * Open an existing database for reads only. Not `{ readonly: true }`: a WAL
 * database whose last writer closed cleanly has no -shm file, and a readonly
 * connection cannot create one, so the open fails with SQLITE_CANTOPEN.
 */
export function openQueryOnly(path: string): Database {
  const db = new Database(path, { readwrite: true, create: false });
  db.exec("PRAGMA busy_timeout=500; PRAGMA query_only=ON;");
  return db;
}

// busy_timeout first: journal_mode=WAL needs a lock and would fail fast with
// SQLITE_BUSY while another process is writing. Keep the combined string for
// callers; prefer applyConnectionPragmas() — journal_mode=WAL on a brand-new
// file can return SQLITE_BUSY in a few milliseconds and does not honor
// busy_timeout (even when it is set in a prior exec).
export const CONNECTION_PRAGMAS = "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;";

/** True for bun:sqlite SQLITE_BUSY (code string, errno 5, "database is locked"). */
export function isSqliteBusy(err: unknown): boolean {
  const e = err as { message?: string; code?: string | number; errno?: number };
  return e?.code === "SQLITE_BUSY" || e?.code === 5 || e?.errno === 5
    || (typeof e?.message === "string"
      && (e.message.includes("SQLITE_BUSY") || e.message.includes("database is locked")));
}

/** Retry `fn` on SQLITE_BUSY. Backoff yields with Bun.sleepSync — it does not spin the CPU. */
export function retryOnBusy<T>(fn: () => T, maxRetries = 8): T {
  let last: unknown;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return fn();
    } catch (err) {
      if (!isSqliteBusy(err)) throw err;
      last = err;
      if (i < maxRetries - 1) Bun.sleepSync(Math.min(50 * 2 ** i, 200));
    }
  }
  throw last;
}

/**
 * Apply WAL connection pragmas. Sets busy_timeout first, then retries
 * journal_mode=WAL in userspace because SQLite does not wait out the timeout
 * when several processes convert a brand-new file to WAL at once.
 */
export function applyConnectionPragmas(db: Database, maxRetries = 8): void {
  db.exec("PRAGMA busy_timeout=5000;");
  retryOnBusy(() => {
    db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;");
  }, maxRetries);
}

/** Counts memories as used; append `(?, ?, ...)` with their ids. */
export const RECORD_USAGE_SQL =
  `UPDATE memories SET last_used_at = datetime('now'), last_recalled_at = datetime('now'),
          recall_count = recall_count + 1,
          first_recalled_at = COALESCE(first_recalled_at, datetime('now'))
   WHERE id IN `;

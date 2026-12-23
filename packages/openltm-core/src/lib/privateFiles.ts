/**
 * privateFiles.ts — keep memory files readable by their owner only.
 *
 * Memories are stored as plain text, including ones tagged `private`, and the
 * settings table and config.json can hold provider API keys. Dependency-free
 * (node builtins only) so hooks can import it by relative path.
 *
 * LTM_DB_SHARED=1 opts out, for a database shared between OS users on purpose.
 */
import { chmodSync, closeSync, mkdirSync, openSync, readdirSync, statSync, writeFileSync } from "fs";
import { basename, dirname, join } from "path";

export const PRIVATE_FILE_MODE = 0o600;

function sharedOnPurpose(): boolean {
  return process.env["LTM_DB_SHARED"] === "1";
}

/** Drop group/other access. False when it was already private or cannot be changed (another owner, Windows). */
function tighten(path: string): boolean {
  try {
    const mode = statSync(path).mode & 0o777;
    if ((mode & 0o077) === 0) return false;
    chmodSync(path, mode & 0o700);
    return true;
  } catch {
    return false;
  }
}

/**
 * Call before opening a writable database. A missing file is created empty and
 * private (SQLite gives -wal and -shm the main file's mode); an existing one
 * loses group/other access, together with its -wal, -shm and backups.
 */
export function ensurePrivateDbFile(path: string): void {
  if (!path || path === ":memory:" || path.startsWith("file:") || sharedOnPurpose()) return;
  try {
    closeSync(openSync(path, "ax", PRIVATE_FILE_MODE));
    return;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") return; // let SQLite report the real problem
  }
  if (!tighten(path)) return;
  const dir = dirname(path);
  const name = basename(path);
  try {
    for (const f of readdirSync(dir)) {
      if (f === `${name}-wal` || f === `${name}-shm` || f.startsWith(`${name}.bak-`)) tighten(join(dir, f));
    }
  } catch { /* unreadable directory: the database itself is already private */ }
}

/** Files this process creates from now on are private. For entry points only: umask is process-wide. */
export function usePrivateUmask(): void {
  if (!sharedOnPurpose()) process.umask(0o077);
}

/** Write a file that may hold secrets, also tightening one that already exists. */
export function writePrivateFile(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  if (!sharedOnPurpose()) tighten(path);
  writeFileSync(path, content, sharedOnPurpose() ? undefined : { mode: PRIVATE_FILE_MODE });
}

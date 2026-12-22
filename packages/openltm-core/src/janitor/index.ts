/**
 * janitor/index.ts — Janitor orchestrator.
 * Runs inside the server.ts process, sharing the DB instance.
 * Coordinates decay, promote, dedup, and embedding generation.
 */
import { getSetting, setSetting, getDb } from "../shared-db.js";
import { runDecay, type DecayResult } from "./decay.js";
import { findDuplicates, saveDedupCandidates, type DedupResult } from "./dedup.js";
import { embedMissingMemories } from "./embeddings.js";
import { runPromote, runAutoAccept, type PromoteResult } from "./promote.js";
import { detectContradictions, stageContradictions } from "./supersedes.js";
import { runArchive, type ArchiveResult } from "./archive.js";
import { backupIfDue } from "../backup.js";
import { SETTING_KEYS, getDefault } from "./providers/types.js";

export interface JanitorStatus {
  /** Whether the janitor is currently running. */
  running: boolean;
  /** Last run timestamp (ISO string) or null if never run. */
  lastRun: string | null;
  /** Result of the last run. */
  lastResult: JanitorRunResult | null;
  /** Auto-run interval in minutes (0 = disabled). */
  intervalMinutes: number;
  /** Next scheduled run (ISO string) or null if auto-run disabled. */
  nextRun: string | null;
}

export interface JanitorRunResult {
  timestamp: string;
  /** Duration in milliseconds. */
  durationMs: number;
  /** Path of the routine backup taken first, or null when the last one is under a day old. */
  backup: string | null;
  embed: { embedded: number };
  decay: DecayResult;
  archive: ArchiveResult;
  promote: PromoteResult;
  /** Pending auto-promoted memories accepted unreviewed (0 unless ltm.promote.autoAcceptDays is set). */
  accept: { accepted: number };
  /** Contradiction pairs newly staged for review. */
  conflicts: { staged: number };
  dedup: { pairsCompared: number; candidatesFound: number };
  errors: string[];
}

let _running = false;
let _lastRun: string | null = null;
let _lastResult: JanitorRunResult | null = null;
let _interval: ReturnType<typeof setInterval> | null = null;

/**
 * Run the janitor under the cross-process file lock the standalone CLI uses
 * (`<db>.janitor.lock`), so graph-server, its interval, the Honker scheduler,
 * the SessionEnd trigger and `ltm janitor run` never curate one DB at once.
 * Returns null when another process holds the lock.
 */
export async function runJanitorExclusive(): Promise<JanitorRunResult | null> {
  const { acquireJanitorLock } = await import("./lock.js");
  const { getConfiguredDbPath } = await import("../shared-db.js");
  const lock = acquireJanitorLock(getConfiguredDbPath());
  if (!lock.acquired) return null;
  try {
    return await runJanitor();
  } finally {
    lock.release();
  }
}

/**
 * Run all janitor tasks in sequence:
 * 0. Back the database up, at most once a day
 * 1. Embed missing memories (required for dedup)
 * 2. Decay stale memories
 * 3. Archive evicted deprecated memories
 * 4. Promote eligible context_items, then auto-accept old unreviewed ones when the owner opted in
 * 5. Stage contradictions per project scope
 * 6. Find duplicates (no auto-merge without LLM verification)
 */
export async function runJanitor(): Promise<JanitorRunResult> {
  if (_running) {
    throw new Error("Janitor is already running");
  }

  _running = true;
  const startTime = Date.now();
  const errors: string[] = [];

  let backupPath: string | null = null;
  let embedCount = 0;
  let decayResult: DecayResult = { refreshed: 0, deprecated: 0 };
  let archiveResult: ArchiveResult = { archived: 0 };
  let promoteResult: PromoteResult = {
    promoted: 0,
    skipped: 0,
    scanned: 0,
  };
  let accepted = 0;
  let conflictsStaged = 0;
  let dedupResult: DedupResult = {
    pairsCompared: 0,
    candidates: [],
    autoMerged: 0,
  };

  try {
    // 0. Routine backup, before anything below changes a row
    try {
      backupPath = await backupIfDue(getDb());
    } catch (e) {
      errors.push(`backup: ${String(e)}`);
    }

    // 1. Embed missing memories
    try {
      embedCount = await embedMissingMemories();
    } catch (e) {
      errors.push(`embed: ${String(e)}`);
    }

    // 2. Decay stale memories (batch SQL refresh + deprecation)
    try {
      decayResult = runDecay();
    } catch (e) {
      errors.push(`decay: ${String(e)}`);
    }

    // 3. Archive evicted deprecated memories
    try {
      archiveResult = runArchive();
    } catch (e) {
      errors.push(`archive: ${String(e)}`);
    }

    // 4. Promote context_items
    try {
      promoteResult = runPromote();
    } catch (e) {
      errors.push(`promote: ${String(e)}`);
    }

    // 4b. Auto-accept old unreviewed promotions (opt-in; off by default)
    try {
      accepted = runAutoAccept().accepted;
    } catch (e) {
      errors.push(`accept: ${String(e)}`);
    }

    // 5. Stage contradictions for review in every active scope (null = global)
    try {
      const db = getDb();
      const scopes = db
        .query<{ scope: string | null }, []>("SELECT DISTINCT project_scope AS scope FROM memories WHERE status = 'active'")
        .all()
        .map(r => r.scope);
      if (!scopes.includes(null)) scopes.push(null);
      db.transaction(() => {
        for (const scope of scopes) conflictsStaged += stageContradictions(detectContradictions(scope));
      })();
    } catch (e) {
      errors.push(`conflicts: ${String(e)}`);
    }

    // 6. Find duplicates and save as pending for review
    try {
      dedupResult = await findDuplicates(0.85, true);
      if (dedupResult.candidates.length > 0) {
        saveDedupCandidates(dedupResult.candidates);
      }
    } catch (e) {
      errors.push(`dedup: ${String(e)}`);
    }
  } finally {
    _running = false;
  }

  const result: JanitorRunResult = {
    timestamp: new Date().toISOString(),
    durationMs: Date.now() - startTime,
    backup: backupPath,
    embed: { embedded: embedCount },
    decay: decayResult,
    archive: archiveResult,
    promote: promoteResult,
    accept: { accepted },
    conflicts: { staged: conflictsStaged },
    dedup: {
      pairsCompared: dedupResult.pairsCompared,
      candidatesFound: dedupResult.candidates.length,
    },
    errors,
  };

  // Persist run stats to settings for /openltm:health
  await Promise.all([
    setSetting(SETTING_KEYS.JANITOR_LAST_RUN_AT,          result.timestamp),
    setSetting(SETTING_KEYS.JANITOR_LAST_DECAY_REFRESHED, String(decayResult.refreshed)),
    setSetting(SETTING_KEYS.JANITOR_LAST_DEPRECATED,      String(decayResult.deprecated)),
    setSetting(SETTING_KEYS.JANITOR_LAST_ARCHIVED,        String(archiveResult.archived)),
  ]);

  // WAL hygiene + query planner refresh
  try {
    const db = getDb();
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    db.exec("PRAGMA analysis_limit=400");
    db.exec("ANALYZE");
  } catch { /* non-fatal — next run will retry */ }

  _lastRun = result.timestamp;
  _lastResult = result;

  return result;
}

/** Get current janitor status. */
export function getJanitorStatus(): JanitorStatus {
  const intervalMinutes = Number.parseInt(
    getSetting(SETTING_KEYS.JANITOR_INTERVAL_MINUTES) ||
      getDefault(SETTING_KEYS.JANITOR_INTERVAL_MINUTES),
    10,
  );

  let nextRun: string | null = null;
  if (intervalMinutes > 0 && _lastRun) {
    const lastRunTime = new Date(_lastRun).getTime();
    const nextRunTime = lastRunTime + intervalMinutes * 60 * 1000;
    nextRun = new Date(nextRunTime).toISOString();
  }

  return {
    running: _running,
    lastRun: _lastRun,
    lastResult: _lastResult,
    intervalMinutes,
    nextRun,
  };
}

/**
 * Start auto-run interval. Called by server.ts on startup if interval > 0.
 * Safe to call multiple times — clears any existing interval first.
 */
export function startAutoRun(): void {
  stopAutoRun();

  const intervalMinutes = Number.parseInt(
    getSetting(SETTING_KEYS.JANITOR_INTERVAL_MINUTES) ||
      getDefault(SETTING_KEYS.JANITOR_INTERVAL_MINUTES),
    10,
  );

  if (intervalMinutes <= 0) return;

  const intervalMs = intervalMinutes * 60 * 1000;
  _interval = setInterval(async () => {
    try {
      await runJanitorExclusive();
    } catch {
      // Logged in result.errors — don't crash the interval
    }
  }, intervalMs);
}

/** Stop auto-run interval. */
export function stopAutoRun(): void {
  if (_interval) {
    clearInterval(_interval);
    _interval = null;
  }
}

// Re-export sub-modules for direct access from server routes
export { approveMemory, getPendingMemories, rejectMemory, listRecentlyAutoAccepted } from "./promote.js";
export { mergeMemories, parseDedupSource } from "./dedup.js";
export { supersede, stageContradictions, listStagedConflicts, detectContradictions, sanitizeStagingTerm, acceptStagedConflict, rejectStagedConflict, coexistStagedConflict } from "./supersedes.js";
export type { Contradiction, StagedConflict } from "./supersedes.js";
export { touchMemory } from "./decay.js";
export { getEmbeddingProvider, semanticSearch, findSimilarMemories } from "./embeddings.js";
export { runArchive } from "./archive.js";

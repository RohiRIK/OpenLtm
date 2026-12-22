/**
 * cli/backup.ts — `ltm backup [list|create|restore <latest|file>] [--json]`.
 *
 * `list` and `restore` never open the live database normally, so they work
 * when it is damaged.
 */
import { inspectBackup, listBackups, restoreBackup } from "../backup.js";

export interface BackupCommandResult {
  exitCode: number;
  output: string;
}

const HELP = [
  "",
  "  ltm backup [list] [--json]           List backups, newest first",
  "  ltm backup create [--json]           Back the database up now",
  "  ltm backup restore latest [--json]   Go back to the newest healthy backup",
  "  ltm backup restore <file> [--json]   Go back to a specific one",
  "",
  "  The janitor takes one a day and keeps 5 (LTM_BACKUP_RETENTION; 0 = none).",
  "  Restoring keeps the replaced database next to it as *.before-restore-*.",
  "  Close your agents first: it refuses while the database is in use.",
  "",
].join("\n");

function size(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

export async function runBackupCommand(argv: string[]): Promise<BackupCommandResult> {
  if (argv.includes("--help") || argv.includes("-h")) return { exitCode: 0, output: HELP };
  const json = argv.includes("--json");
  const [action = "list", target, ...extra] = argv.filter((a) => a !== "--json");
  const usage = (message: string) => ({ exitCode: 1, output: `  ltm backup: ${message}\n${HELP}` });
  const unknown = argv.find((a) => a.startsWith("--") && a !== "--json");
  if (unknown) return usage(`unknown option '${unknown}'`);
  if (extra.length > 0 || (target && action !== "restore")) return usage("too many arguments");

  const { getConfiguredDbPath, getDb, waitForInit } = await import("../shared-db.js");
  const dbPath = getConfiguredDbPath();

  try {
    if (action === "list") {
      const backups = listBackups(dbPath).map((b) => ({ ...b, ...inspectBackup(b.path) }));
      if (json) return { exitCode: 0, output: JSON.stringify({ databasePath: dbPath, backups }, null, 2) };
      if (backups.length === 0) return { exitCode: 0, output: `  No backups of ${dbPath} yet. 'ltm backup create' makes one.` };
      const lines = backups.map((b) =>
        `  ${b.createdAt}  ${size(b.bytes).padStart(8)}  ${b.problem ? `NOT USABLE: ${b.problem}` : `${b.memories} memories`}\n    ${b.path}`);
      return { exitCode: 0, output: lines.join("\n") };
    }
    if (action === "create") {
      const { backupDb } = await import("../migrations.js");
      const { existsSync } = await import("fs");
      await waitForInit();
      const path = await backupDb(new Date(), getDb());
      const created = existsSync(path);
      if (json) return { exitCode: 0, output: JSON.stringify({ path: created ? path : null }) };
      return { exitCode: 0, output: created ? `  Backup: ${path}` : "  The database is empty; nothing to back up." };
    }
    if (action === "restore") {
      if (!target) return usage("name a backup file, or 'latest'");
      const r = restoreBackup(dbPath, target);
      if (json) return { exitCode: 0, output: JSON.stringify(r, null, 2) };
      return {
        exitCode: 0,
        output: [
          `  Restored ${r.memories} memories from ${r.restoredFrom}`,
          ...(r.previousDb ? [`  The replaced database is kept at ${r.previousDb}`] : []),
          "  Start your agents again; the first one brings the database up to date.",
        ].join("\n"),
      };
    }
    return usage(`unknown action '${action}'`);
  } catch (err) {
    return { exitCode: 1, output: `  ltm backup ${action}: ${(err as Error).message}` };
  }
}

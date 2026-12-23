/**
 * cli/doctor.ts — `ltm doctor [--fix] [--deep] [--json]`: database health.
 *
 * Opening the database runs normal initialization/migrations. Diagnosis does
 * not apply repairs unless --fix is passed; repairs take a backup first.
 */
import { checkIntegrity, repairIntegrity, type IntegrityCheck, type IntegrityReport } from "../integrity.js";

export interface DoctorCommandResult {
  exitCode: number;
  output: string;
}

const HELP = [
  "",
  "  ltm doctor [--fix] [--deep] [--json]",
  "",
  "  Checks the memory database: SQLite integrity, rows pointing at deleted",
  "  memories, full-text indexes, vectors from another embedding model, the",
  "  vec index, and superseded memories with no replacement.",
  "  Shows the database path, applied schema and configured embedding provider.",
  "  Startup can initialize or migrate the database, even without --fix.",
  "",
  "    --fix    Back up the database, then repair what can be repaired safely",
  "             (rebuild indexes, delete orphan rows). Memory text and status",
  "             are never changed.",
  "    --deep   Full PRAGMA integrity_check instead of quick_check",
  "    --json   Machine-readable output",
  "",
].join("\n");

function line(c: IntegrityCheck): string {
  return `  ${c.ok ? "✓" : "✗"} ${c.message}${!c.ok && c.fix ? `  [--fix: ${c.fix}]` : ""}`;
}

function render(report: IntegrityReport): string {
  return report.checks.map(line).join("\n");
}

async function embeddingDetails() {
  try {
    const { getEmbeddingProvider } = await import("../embeddings.js");
    const p = await getEmbeddingProvider();
    // Identifying the configured provider requires no availability probe.
    return { name: p.name, activeModel: p.name === "disabled" ? null : p.model };
  } catch {
    return { name: null, activeModel: null };
  }
}

export async function runDoctorCommand(argv: string[]): Promise<DoctorCommandResult> {
  if (argv.includes("--help") || argv.includes("-h")) return { exitCode: 0, output: HELP };
  const unknown = argv.filter((a) => !["--fix", "--deep", "--json"].includes(a));
  if (unknown.length > 0) return { exitCode: 1, output: `  ltm doctor: unknown option '${unknown[0]}'\n${HELP}` };
  const fix = argv.includes("--fix");
  const json = argv.includes("--json");
  const embedding = await embeddingDetails();
  const opts = { deep: argv.includes("--deep"), activeModel: embedding.activeModel };

  const { waitForInit, getDb, getConfiguredDbPath } = await import("../shared-db.js");
  try {
    await waitForInit();
  } catch (err) {
    const { damagedDbAdvice, isDamagedDbError } = await import("../backup.js");
    const message = (err as Error).message;
    const advice = isDamagedDbError(err) ? damagedDbAdvice(getConfiguredDbPath()) : null;
    if (json) return { exitCode: 1, output: JSON.stringify({ ok: false, error: message, advice, databasePath: getConfiguredDbPath() }, null, 2) };
    return { exitCode: 1, output: `  Database: ${JSON.stringify(getConfiguredDbPath())}\n  ✗ Cannot open it: ${message}${advice ? `\n\n${advice.replace(/^/gm, "  ")}` : ""}` };
  }
  const db = getDb();
  const runtime = {
    databasePath: getConfiguredDbPath(),
    schemaVersion: db.query<{ version: number | null }, []>("SELECT MAX(version) AS version FROM _schema_version").get()?.version ?? null,
    embeddingProvider: embedding.name,
  };
  const providerLabel = runtime.embeddingProvider === "disabled"
    ? "disabled (keyword search)"
    : runtime.embeddingProvider ? `${runtime.embeddingProvider} (not probed)` : "unknown";
  const header = [
    `  Database: ${JSON.stringify(runtime.databasePath)}`,
    `  Applied schema: ${runtime.schemaVersion ?? "unknown"}`,
    `  Embedding provider: ${providerLabel}`,
  ].join("\n");
  const report = checkIntegrity(db, opts);

  if (!fix) {
    if (json) return { exitCode: report.ok ? 0 : 1, output: JSON.stringify({ ...report, runtime }, null, 2) };
    const fixable = report.checks.some((c) => !c.ok && c.fix);
    const tail = report.ok ? "\n  Database is healthy." : fixable ? "\n  Run 'ltm doctor --fix' to repair (a backup is taken first)." : "";
    return { exitCode: report.ok ? 0 : 1, output: `${header}\n\n${render(report)}${tail}` };
  }

  try {
    const result = await repairIntegrity(db, report, opts);
    if (json) return { exitCode: result.after.ok ? 0 : 1, output: JSON.stringify({ before: report, ...result, runtime }, null, 2) };
    const out = [header, "", render(report), ""];
    if (result.applied.length === 0) out.push("  Nothing to repair automatically.");
    else {
      if (result.backupPath) out.push(`  Backup: ${result.backupPath}`);
      for (const a of result.applied) out.push(`  fixed ${a.id}: ${a.detail}`);
      out.push("", "  After repair:", render(result.after));
    }
    return { exitCode: result.after.ok ? 0 : 1, output: out.join("\n") };
  } catch (err) {
    return { exitCode: 1, output: `${header}\n\n${render(report)}\n\n  ltm doctor --fix: ${(err as Error).message}` };
  }
}

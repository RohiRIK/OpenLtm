#!/usr/bin/env bun
/**
 * cli/bin.ts — ltm CLI entrypoint.
 *
 * Usage:
 *   bunx @rohirik/openltm-core                    # auto-detect agents
 *   bunx @rohirik/openltm-core --claude           # Claude Code only
 *   bunx @rohirik/openltm-core --opencode         # OpenCode only
 *   bunx @rohirik/openltm-core --pi               # Pi only
 *   bunx @rohirik/openltm-core --dry-run --claude # preview without writing
 *
 *   bunx @rohirik/openltm-core hook --name <hookName>  # lifecycle hook entrypoint
 *   bunx @rohirik/openltm-core janitor run             # curate the DB, no server needed
 *   bunx @rohirik/openltm-core mcp-serve               # MCP server
 */
import { usePrivateUmask } from "../lib/privateFiles.js";
import { runInstallCli } from "./install.js";
import { runHook } from "./hook.js";
import { runMemoryCli } from "./memory.js";
import { runJanitorCli } from "./janitor.js";

function printHelp(): void {
  process.stdout.write(
    [
      "",
      "  bunx @rohirik/openltm-core [options]",
      "",
      "  Options:",
      "    --claude        Install into Claude Code",
      "    --opencode      Install into OpenCode",
      "    --pi            Install into Pi",
      "    --dry-run       Preview without writing files",
      "    --version, -v   Print the version",
      "    --help, -h      Show this help",
      "",
      "  Sub-commands:",
      "    memory <cmd>          Read/write memories from the shell (learn, recall,",
      "                          forget, relate, context) — run 'memory --help'",
      "    janitor <cmd>         Curate the DB without graph-server (run, status,",
      "                          schedule, daemon) — run 'janitor --help'",
      "    collection <cmd>      Agent-defined structured types (list, show, define,",
      "                          evolve, archive, restore) — run 'collection --help'",
      "    record <cmd>          Records in a collection (list, get, put, archive,",
      "                          export) — run 'record --help'",
      "    facts extract         Pull entity/slot/value facts (ports, versions, …)",
      "                          from memories; --apply stores them as records",
      "    export --project <p>  Write a project's memory to one portable file",
      "                          (optional --encrypt); 'export --help'",
      "    import <file>         Load a capsule (checksum verified, deduplicated)",
      "    doctor [--fix]        Check the database (integrity, indexes, orphan rows,",
      "                          stale vectors); --fix repairs after a backup",
      "    backup [list]         List backups; 'backup create' makes one, 'backup",
      "                          restore latest' goes back to one",
      "    hive <cmd>            Shared memory between agents (opt-in, closed by",
      "                          default): init, enable, agent add, grant, … — run 'hive --help'",
      "    conflict [list]       List staged memory conflicts; resolve one with",
      "                          'conflict accept|reject|coexist <id>'",
      "    hook --name <event>   Lifecycle hook entrypoint (SessionStart prefill,",
      "                          SessionEnd janitor-if-due, safe no-ops)",
      "    mcp-serve             Start the LTM MCP server (stdio)",
      "    mcp-recall --project <p> --db <path>  Start a read-only single-project MCP server",
      "",
      "  If no target flags are given, agents are auto-detected.",
      "",
    ].join("\n"),
  );
}

async function main(): Promise<void> {
  usePrivateUmask();
  const argv = process.argv.slice(2);

  if (argv[0] === "--help" || argv[0] === "-h" || argv[0] === "help") {
    printHelp();
    process.exit(0);
  }

  if (argv[0] === "--version" || argv[0] === "-v") {
    const { default: pkg } = await import("../../package.json", { with: { type: "json" } });
    process.stdout.write(`${pkg.version}\n`);
    process.exit(0);
  }


  // Sub-command: conflict (list | accept | reject | coexist)
  if (argv[0] === "conflict") {
    const { waitForInit } = await import("../shared-db.js");
    await waitForInit();
    const {
      listStagedConflicts,
      acceptStagedConflict,
      rejectStagedConflict,
      coexistStagedConflict,
    } = await import("../index.js");
    const action = argv[1] ?? "list";
    if (action === "list") {
      const { scrubForEgress } = await import("../secretsScrubber.js");
      const rows = listStagedConflicts(50).map((r) => ({
        ...r,
        term: r.term ? scrubForEgress(r.term) : r.term,
      }));
      process.stdout.write(JSON.stringify(rows, null, 2) + "\n");
      process.exit(0);
    }
    const id = Number.parseInt(argv[2] ?? "", 10);
    if (!Number.isFinite(id)) {
      process.stderr.write("  ltm conflict: need staging id\n");
      process.exit(1);
    }
    let ok = false;
    if (action === "accept") ok = acceptStagedConflict(id);
    else if (action === "reject") ok = rejectStagedConflict(id);
    else if (action === "coexist") ok = coexistStagedConflict(id);
    else {
      process.stderr.write(`  ltm conflict: unknown action '${action}'\n`);
      process.exit(1);
    }
    process.stdout.write(JSON.stringify({ ok, action, id }) + "\n");
    process.exit(ok ? 0 : 1);
  }

  // Sub-command: facts — rule-based fact extraction into the facts collection
  if (argv[0] === "facts") {
    const { runFactsCommand } = await import("./facts.js");
    const result = await runFactsCommand(argv.slice(1));
    (result.exitCode === 0 ? process.stdout : process.stderr).write(result.output + "\n");
    process.exit(result.exitCode);
  }

  // Sub-commands: export / import — a project's memory as one capsule file
  if (argv[0] === "export" || argv[0] === "import") {
    const { runExportCommand, runImportCommand } = await import("./capsule.js");
    const result = argv[0] === "export" ? await runExportCommand(argv.slice(1)) : await runImportCommand(argv.slice(1));
    (result.exitCode === 0 ? process.stdout : process.stderr).write(result.output + "\n");
    process.exit(result.exitCode);
  }

  // Sub-command: hive — the owner's controls for the shared hive memory (no main DB needed)
  if (argv[0] === "hive") {
    const { runHiveCommand } = await import("./hive.js");
    const result = await runHiveCommand(argv.slice(1));
    (result.exitCode === 0 ? process.stdout : process.stderr).write(result.output + "\n");
    process.exit(result.exitCode);
  }

  // Sub-command: doctor — database health checks and safe repair
  if (argv[0] === "doctor") {
    const { runDoctorCommand } = await import("./doctor.js");
    const result = await runDoctorCommand(argv.slice(1));
    (result.exitCode === 0 ? process.stdout : process.stderr).write(result.output + "\n");
    process.exit(result.exitCode);
  }

  // Sub-command: backup — list, create, restore (works on a damaged database)
  if (argv[0] === "backup") {
    const { runBackupCommand } = await import("./backup.js");
    const result = await runBackupCommand(argv.slice(1));
    (result.exitCode === 0 ? process.stdout : process.stderr).write(result.output + "\n");
    process.exit(result.exitCode);
  }

  // Sub-commands: collection / record — the owner's view of agent-defined collections
  if (argv[0] === "collection" || argv[0] === "record") {
    const { runCollectionCommand, runRecordCommand } = await import("./collections.js");
    const result = argv[0] === "collection" ? await runCollectionCommand(argv.slice(1)) : await runRecordCommand(argv.slice(1));
    (result.exitCode === 0 ? process.stdout : process.stderr).write(result.output + "\n");
    process.exit(result.exitCode);
  }

  // Sub-command: memory (learn | recall | forget | relate | context)
  if (argv[0] === "memory") {
    const exitCode = await runMemoryCli(argv.slice(1));
    process.exit(exitCode);
  }

  // Sub-command: janitor (run | status | schedule | daemon)
  if (argv[0] === "janitor") {
    const exitCode = await runJanitorCli(argv.slice(1));
    process.exit(exitCode);
  }

  // Sub-command: hook
  if (argv[0] === "hook") {
    const nameIdx = argv.indexOf("--name");
    const hookName = nameIdx !== -1 ? (argv[nameIdx + 1] ?? "") : "";
    if (!hookName) {
      process.stderr.write("  ltm hook: missing --name argument\n");
      process.exit(1);
    }
    await runHook(hookName);
    return;
  }

  if (argv[0] === "mcp-recall") {
    const { startProjectRecall } = await import("../mcp/project-recall.js");
    await startProjectRecall(argv.slice(1));
    return;
  }

  // Sub-command: mcp-serve — run the LTM MCP server on stdio
  if (argv[0] === "mcp-serve") {
    const { startMcpServer } = await import("../mcp/server.js");
    const { deriveProjectFromCwd } = await import("../prefill.js");
    // Context tools default to the project of the directory the host started us in.
    await startMcpServer({ defaultProject: () => deriveProjectFromCwd(process.cwd()) });
    return; // keep the process alive — transport owns the event loop
  }

  // Unknown positional sub-command: print help + exit 1. Never fall through
  // to the install wizard (e.g. `ltm memry learn ...` must not start installing).
  if (argv[0] && !argv[0].startsWith("--")) {
    process.stderr.write(`  ltm: unknown sub-command '${argv[0]}'\n`);
    printHelp();
    process.exit(1);
  }

  // Parse installer flags
  let claude = false;
  let opencode = false;
  let pi = false;
  let dryRun = false;

  for (const arg of argv) {
    if (arg === "--claude") claude = true;
    else if (arg === "--opencode") opencode = true;
    else if (arg === "--pi") pi = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else {
      // A typo (`--claud`) must not fall through to an auto-detect install.
      process.stderr.write(`  ltm: unknown option '${arg}'\n`);
      printHelp();
      process.exit(1);
    }
  }

  const result = await runInstallCli({
    targets: { claude, opencode, pi },
    dryRun,
  });

  process.exit(result.exitCode);
}

main().catch((err: unknown) => {
  process.stderr.write(`\n  ltm fatal: ${String(err)}\n\n`);
  process.exit(1);
});

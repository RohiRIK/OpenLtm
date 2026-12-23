#!/usr/bin/env bun
/**
 * bench/builtin-memory.ts — what reaches the model: OpenLTM next to Claude
 * Code's built-in auto memory, as the number of saved memories grows.
 *
 * No model runs, so this does not measure answers. It measures whether the
 * memory a prompt needs is in front of the model:
 *   - auto memory: the first 200 lines or 25 KB of MEMORY.md, loaded every
 *     session (https://code.claude.com/docs/en/memory). Modelled at its best:
 *     one line per memory holding its whole text. Which line falls past the
 *     limit is a matter of order, so the score is the share of lines loaded.
 *     Claude still has to notice the line; it is told to trim a long index.
 *   - OpenLTM prompt: the up to 5 memories the UserPromptSubmit hook adds.
 *   - OpenLTM recall: the top 10 of the `recall` tool, when the agent calls it.
 * Embeddings are off by default here, as in an install without a local server.
 * --semantic uses the configured one (docs/15-local-embeddings.md) and changes
 * only the recall columns: the prompt hook never calls an embedding server.
 *
 * Prompts: "same words" is the labelled corpus the hook was tuned on.
 * "Other words" was written for this benchmark, before its first run, to ask
 * for the same memories in different vocabulary. Do not tune against it.
 * Filler memories are bullet points from CHANGELOG.md and docs/, saved to every project.
 *
 * Usage (repo root): bun run bench:builtin [-- --semantic] [--verbose]
 */
import { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { CORPUS, PROMPTS } from "../../src/__tests__/hooks/fixtures/promptRecallCorpus";
import { embedMissingMemories } from "../../packages/openltm-core/src/janitor/embeddings";
import { formatPromptRecall, searchPromptMemories } from "../../hooks/lib/promptRecall";
import { initSandboxDb, makeSandbox, PROJECT_ROOT, runHook } from "../../src/__tests__/hooks/hookHarness";

const INDEX_MAX_LINES = 200;
const INDEX_MAX_BYTES = 25 * 1024;
const SIZES = [35, 100, 200, 700];

export const OTHER_WORDS: Array<{ project: string; prompt: string; want: string }> = [
  { project: "openltm", prompt: "one spec leaves state behind and a different file breaks because of it", want: "o1" },
  { project: "openltm", prompt: "the scripts triggered by the editor can't find the runtime executable", want: "o2" },
  { project: "openltm", prompt: "which files carry the release number?", want: "o3" },
  { project: "openltm", prompt: "can I just change the old schema change file since nobody noticed?", want: "o14" },
  { project: "openltm", prompt: "two background cleanups are fighting over the same data", want: "o8" },
  { project: "openltm", prompt: "the visual dashboard refuses requests coming from another website", want: "o10" },
  { project: "openltm", prompt: "how do we combine keyword and meaning-based search results?", want: "o16" },
  { project: "openltm", prompt: "where do our packages get their credentials when we ship them?", want: "o13" },
  { project: "openltm", prompt: "startup hangs if the vector model isn't reachable", want: "o18" },
  { project: "openltm", prompt: "is there anything dangerous about running the unit suite on my own laptop?", want: "o23" },
  { project: "shop-web", prompt: "customers see an outdated basket price when paying", want: "s2" },
  { project: "shop-web", prompt: "payment provider callbacks are rejected as not authentic", want: "s3" },
  { project: "shop-web", prompt: "what did we pick for client state management?", want: "s5" },
  { project: "shop-web", prompt: "typing in the lookup box fires too many requests", want: "s8" },
  { project: "shop-web", prompt: "the config value is there on the backend but empty in the frontend", want: "s9" },
  { project: "shop-web", prompt: "server and browser render a different time and React complains", want: "s13" },
  { project: "shop-web", prompt: "how do shoppers get their receipt after buying?", want: "s11" },
  { project: "shop-web", prompt: "check the discount voucher in the browser before submitting", want: "s14" },
  { project: "shop-web", prompt: "how long do we keep catalog responses before refetching?", want: "s12" },
  { project: "shop-web", prompt: "pictures from the new supplier domain don't load", want: "s4" },
  { project: "billing-api", prompt: "a client was charged the wrong sum, change their bill from last month", want: "b2" },
  { project: "billing-api", prompt: "rounding errors when adding up prices", want: "b3" },
  { project: "billing-api", prompt: "the same payment notification got processed twice", want: "b9" },
  { project: "billing-api", prompt: "someone is hammering our login, where do we throttle?", want: "b10" },
  { project: "billing-api", prompt: "the generated bill document has squares in place of letters", want: "b13" },
  { project: "billing-api", prompt: "what do we charge someone who upgrades mid-month?", want: "b14" },
  { project: "billing-api", prompt: "the pool runs out of handles when traffic is high", want: "b6" },
  { project: "billing-api", prompt: "which linter should I run?", want: "b8" },
  { project: "billing-api", prompt: "accessing related objects blows up in the non-blocking endpoints", want: "b15" },
  { project: "billing-api", prompt: "data I insert in one check shows up in the next one", want: "b4" },
];

function filler(): string[] {
  const docs = readdirSync(join(PROJECT_ROOT, "docs")).filter((f) => f.endsWith(".md")).sort().map((f) => join("docs", f));
  const text = ["CHANGELOG.md", ...docs].map((f) => readFileSync(join(PROJECT_ROOT, f), "utf-8")).join("\n");
  const seen = new Set<string>();
  for (const line of text.split("\n")) {
    const item = /^\s*(?:-|\d+\.) (.*)$/.exec(line)?.[1];
    if (!item) continue;
    const t = item.replace(/\*\*/g, "").trim();
    if (t.length >= 60 && t.length <= 400) seen.add(t);
  }
  return [...seen];
}

/** Share of a one-line-per-memory MEMORY.md that is loaded, and its loaded size. */
export function autoMemoryCoverage(lines: string[]): { share: number; bytes: number } {
  let bytes = 0;
  let n = 0;
  for (const line of lines) {
    const size = Buffer.byteLength(`- ${line}\n`);
    if (n === INDEX_MAX_LINES || bytes + size > INDEX_MAX_BYTES) break;
    bytes += size;
    n++;
  }
  return { share: lines.length ? n / lines.length : 1, bytes };
}

async function main(): Promise<void> {
  const semantic = process.argv.includes("--semantic");
  if (!semantic) process.env["LTM_EMBED_PROVIDER"] = "disabled";
  const verbose = process.argv.includes("--verbose");
  const projects = ["openltm", "shop-web", "billing-api"];
  const extra = filler();
  const same = PROMPTS.filter((p) => projects.includes(p.project))
    .flatMap((p) => p.want.map((want) => ({ project: p.project, prompt: p.prompt, want })));
  const rows: Array<Record<string, string | number>> = [];
  const pct = (n: number, of: number) => `${Math.round((n / of) * 100)}%`;

  for (const size of SIZES) {
    const sb = makeSandbox(`bench-builtin-${size}`);
    try {
      initSandboxDb(sb);
      const keyOf = new Map<number, string>();
      const perProject = new Map<string, string[]>();
      const db = new Database(sb.dbPath);
      db.exec("PRAGMA busy_timeout=5000");
      const insert = db.prepare("INSERT INTO memories (content, title, category, importance, confidence, status, dedup_key, project_scope) VALUES (?, ?, ?, 3, 1.0, 'active', ?, ?)");
      db.transaction(() => {
        for (const project of projects) {
          const own = CORPUS.filter((m) => m.project === project || m.project === null);
          const need = size - own.length;
          if (need > extra.length) throw new Error(`the docs have only ${extra.length} usable lines`);
          const pad = need > 0 ? Array.from({ length: need }, (_, i) => extra[Math.floor((i * extra.length) / need)]!) : [];
          perProject.set(project, [...own.map((m) => m.content), ...pad]);
          for (const m of CORPUS.filter((c) => c.project === project)) {
            keyOf.set(Number(insert.run(m.content, m.content.slice(0, 60), m.category, m.key, project).lastInsertRowid), m.key);
          }
          pad.forEach((t, i) => insert.run(t, t.slice(0, 60), "pattern", `${project}-pad-${i}`, project));
        }
        for (const m of CORPUS.filter((c) => c.project === null)) {
          keyOf.set(Number(insert.run(m.content, m.content.slice(0, 60), m.category, m.key, null).lastInsertRowid), m.key);
        }
      })();
      db.close();

      process.env["LTM_DB_PATH"] = sb.dbPath;
      const core = await import("@rohirik/openltm-core");
      core.configure({ dbPath: sb.dbPath } as never);
      await core.waitForInit();
      if (semantic) {
        const stored = await embedMissingMemories();
        if (stored === 0) throw new Error("--semantic needs a running embedding server (docs/15-local-embeddings.md)");
      }

      const auto = projects.map((p) => autoMemoryCoverage(perProject.get(p)!));
      const score = async (set: typeof same) => {
        let hook = 0, tool = 0, bytes = 0;
        for (const q of set) {
          const hits = searchPromptMemories(sb.dbPath, { prompt: q.prompt, project: q.project, limit: 5 });
          const inHook = hits.some((h) => keyOf.get(h.id) === q.want);
          const found = await core.recall({ query: q.prompt, project: q.project, limit: 10 } as never) as Array<{ id: number }>;
          const inTool = found.some((m) => keyOf.get(m.id) === q.want);
          if (inHook) hook++;
          if (inTool) tool++;
          if (hits.length) bytes += Buffer.byteLength(formatPromptRecall(hits));
          if (verbose && size === SIZES[0]) console.log(`${inHook ? "✓" : "✗"}${inTool ? "✓" : "✗"} [${q.project}] ${q.prompt} (${q.want})`);
        }
        return { hook: pct(hook, set.length), tool: pct(tool, set.length), bytes: Math.round(bytes / set.length) };
      };
      const a = await score(same);
      const b = await score(OTHER_WORDS);
      const start = await runHook("SessionStart.ts", { cwd: join(sb.base, "openltm"), session_id: "bench", source: "startup" }, sb);
      rows.push({
        memories: size,
        "auto: loaded": pct(auto.reduce((s, x) => s + x.share, 0), auto.length),
        "auto: KB/session": (auto.reduce((s, x) => s + x.bytes, 0) / auto.length / 1024).toFixed(1),
        "same words: prompt": a.hook, "same words: recall": a.tool,
        "other words: prompt": b.hook, "other words: recall": b.tool,
        "ltm: KB at start": (Buffer.byteLength(start.stdout) / 1024).toFixed(1),
        "ltm: KB/prompt": (a.bytes / 1024).toFixed(1),
      });
    } finally {
      sb.cleanup();
    }
  }
  console.log(`Prompts: ${same.length} in the same words, ${OTHER_WORDS.length} in other words. Memories are per project.`);
  console.table(rows);
}

if (import.meta.main) await main();

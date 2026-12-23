/**
 * proposals.ts — Review interface for memory proposals written by EvaluateSession.
 *
 * Proposals live as JSON files in ${CLAUDE_PLUGIN_DATA}/proposals/<session-id>.json.
 * Each file: { proposals: MemoryProposal[], generatedAt: number, project?: string }
 *
 * Decisions and gotchas the janitor promoted from project context wait in the
 * database instead (status = 'pending'). They are listed here too, under the
 * session id "promoted" with the memory id as index, so one review covers both.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, unlinkSync } from "fs";
import { join } from "path";
import { getClaudePluginDataDir } from "./project.js";
import { learn } from "./db.js";
import type { MemoryCategory } from "./db.js";
import { getConfiguredDbPath } from "./shared-db.js";
import { approveMemory, getPendingMemories, rejectMemory } from "./janitor/promote.js";

/** `sessionId` of proposals that are pending rows in the database; their index is the memory id. */
export const PROMOTED_SESSION_ID = "promoted";

interface MemoryProposal {
  content: string;
  category: string;
  importance: number;
  source: string;
}

interface ProposalFile {
  proposals: MemoryProposal[];
  generatedAt: number;
  /** Project of the session that produced them; accepted memories are scoped to it. */
  project?: string;
}

export interface PendingProposal {
  sessionId: string;
  index: number;
  content: string;
  category: string;
  importance: number;
  source: string;
  generatedAt: number;
  project: string | null;
}

function getProposalsDir(): string {
  const base = process.env.CLAUDE_PLUGIN_DATA ?? getClaudePluginDataDir();
  return join(base, "proposals");
}

function readProposalFile(path: string): ProposalFile | null {
  try {
    const raw = readFileSync(path, "utf-8");
    const parsed = JSON.parse(raw) as ProposalFile;
    if (!Array.isArray(parsed.proposals)) return null;
    return parsed;
  } catch {
    return null; // silent: malformed or missing file
  }
}

function listPromoted(): PendingProposal[] {
  if (!existsSync(getConfiguredDbPath())) return []; // listing must not create a database
  return getPendingMemories().filter((m) => m.source === "auto-promote").map((m) => ({
    sessionId: PROMOTED_SESSION_ID,
    index: m.id,
    content: m.content,
    category: m.category,
    importance: m.importance,
    source: "auto-promote",
    generatedAt: Date.parse(`${m.created_at.replace(" ", "T")}Z`),
    project: m.project_scope,
  }));
}

/** True when `id` is a memory the janitor promoted that still waits for review. */
function isPendingPromotion(id: number): boolean {
  return listPromoted().some((p) => p.index === id);
}

export function listPendingProposals(): PendingProposal[] {
  const dir = getProposalsDir();
  const results: PendingProposal[] = listPromoted();
  for (const file of existsSync(dir) ? readdirSync(dir) : []) {
    if (!file.endsWith(".json")) continue;
    const sessionId = file.replace(/\.json$/, "");
    const data = readProposalFile(join(dir, file));
    if (!data) continue;
    for (let i = 0; i < data.proposals.length; i++) {
      const p = data.proposals[i]!;
      results.push({
        sessionId,
        index: i,
        content: p.content,
        category: p.category,
        importance: p.importance,
        source: p.source,
        generatedAt: data.generatedAt,
        project: typeof data.project === "string" && data.project ? data.project : null,
      });
    }
  }
  return results.sort((a, b) => b.importance - a.importance || b.generatedAt - a.generatedAt);
}

/** Session ids are file stems in the proposals dir — reject anything path-like. */
const SESSION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function proposalFilePath(sessionId: string): string | null {
  if (!SESSION_ID_RE.test(sessionId) || sessionId.includes("..")) return null;
  return join(getProposalsDir(), `${sessionId}.json`);
}

export function acceptProposal(sessionId: string, index: number): boolean {
  if (sessionId === PROMOTED_SESSION_ID) return isPendingPromotion(index) && approveMemory(index);
  const filePath = proposalFilePath(sessionId);
  if (!filePath) return false;
  const data = readProposalFile(filePath);
  if (!data) return false;

  const proposal = data.proposals[index];
  if (!proposal) return false;

  learn({
    content: proposal.content,
    category: proposal.category as MemoryCategory,
    importance: proposal.importance,
    source: proposal.source,
    project_scope: typeof data.project === "string" && data.project ? data.project : undefined,
    skipExport: true,
  });

  // Remove the accepted proposal from the file; delete file if empty
  const remaining = data.proposals.filter((_, i) => i !== index);
  if (remaining.length === 0) {
    try { unlinkSync(filePath); } catch {}
  } else {
    writeFileSync(filePath, JSON.stringify({ ...data, proposals: remaining }, null, 2), "utf-8");
  }
  return true;
}

export function rejectProposal(sessionId: string, index: number): boolean {
  if (sessionId === PROMOTED_SESSION_ID) return isPendingPromotion(index) && rejectMemory(index);
  const filePath = proposalFilePath(sessionId);
  if (!filePath) return false;
  const data = readProposalFile(filePath);
  if (!data) return false;

  if (index < 0 || index >= data.proposals.length) return false;

  const remaining = data.proposals.filter((_, i) => i !== index);
  if (remaining.length === 0) {
    try { unlinkSync(filePath); } catch {}
  } else {
    writeFileSync(filePath, JSON.stringify({ ...data, proposals: remaining }, null, 2), "utf-8");
  }
  return true;
}

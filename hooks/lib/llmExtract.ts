/**
 * llmExtract.ts — Shared LLM extraction logic for EvaluateSession and GitCommit.
 * Sends text to an LLM and stores extracted decisions/gotchas/patterns as LTM memories.
 */
import type { MemoryProposal } from "./proposalQueue.js";

import { learn, getLlmConfig, callLlm, type MemoryCategory } from "@rohirik/openltm-core";
const SYSTEM_PROMPT = `Extract learnings from the provided text. Return ONLY valid JSON:
{"decisions":["..."],"gotchas":["..."],"patterns":["..."],"progress":"..."}
- decisions: architectural choices made (max 5, <120 chars each)
- gotchas: problems hit and how fixed (max 5, <120 chars each)
- patterns: reusable patterns discovered (max 5, <120 chars each)
- progress: single sentence of what was accomplished
Write every item in English, translating if the text is in another language.
Empty array if nothing found. No markdown fences.`;

const LEARN_ITEMS: Array<{ key: "decisions" | "gotchas" | "patterns"; category: MemoryCategory; importance: number }> = [
  { key: "decisions", category: "architecture", importance: 3 },
  { key: "gotchas",   category: "gotcha",       importance: 4 },
  { key: "patterns",  category: "pattern",       importance: 3 },
];

/** Input cap in characters: local models run with small context windows, cloud models do not. */
export function extractionInputLimit(limits: { local: number; cloud: number }): number {
  return getLlmConfig()?.provider === "ollama" ? limits.local : limits.cloud;
}

export interface ExtractOptions {
  source: string;
  tags?: string[];
  preamble?: string;
}

type Learning = Omit<MemoryProposal, "source"> & { category: MemoryCategory };

/** One LLM pass over `text`. Null when no provider is configured, the call fails, or the reply is not JSON. */
async function requestLearnings(
  text: string,
  preamble: string | undefined,
): Promise<{ learnings: Learning[]; progress: string | undefined } | null> {
  const cfg = getLlmConfig();
  if (!cfg) return null;

  const input = preamble ? `${preamble}\n\n${text}` : text;
  const raw = await callLlm(cfg, input, { systemPrompt: SYSTEM_PROMPT, maxTokens: 800, raw: true });
  if (!raw) return null;

  let extracted: Partial<Record<"decisions" | "gotchas" | "patterns", unknown>> & { progress?: unknown };
  try {
    extracted = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim());
  } catch {
    return null; // silent: non-JSON reply means no learnings
  }

  const learnings: Learning[] = [];
  for (const { key, category, importance } of LEARN_ITEMS) {
    const items = extracted[key];
    if (!Array.isArray(items)) continue;
    for (const item of items.slice(0, 5)) {
      if (typeof item === "string" && item.length > 10) learnings.push({ content: item, category, importance });
    }
  }
  const { progress } = extracted;
  return { learnings, progress: typeof progress === "string" && progress.length > 5 ? progress : undefined };
}

/** Stores what the LLM extracted. Returns the progress string if there was one. */
export async function extractAndLearn(
  text: string,
  projectName: string,
  opts: ExtractOptions,
): Promise<string | undefined> {
  const result = await requestLearnings(text, opts.preamble);
  if (!result) return undefined;
  for (const item of result.learnings) {
    learn({ ...item, project_scope: projectName, source: opts.source, tags: opts.tags, skipExport: true });
  }
  return result.progress;
}

/** Returns memory proposals without writing to the DB. Caller decides what to persist. */
export async function extractProposals(
  text: string,
  opts: ExtractOptions,
): Promise<{ proposals: MemoryProposal[]; progress: string | undefined }> {
  const result = await requestLearnings(text, opts.preamble);
  if (!result) return { proposals: [], progress: undefined };
  return { proposals: result.learnings.map((item) => ({ ...item, source: opts.source })), progress: result.progress };
}

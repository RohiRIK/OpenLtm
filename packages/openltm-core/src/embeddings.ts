/**
 * embeddings.ts — Provider-agnostic embedding utilities for LTM semantic search.
 * Embedding writes/reads now go through src/dao/embeddings.ts (memory_embeddings table).
 * Embedding generation now goes through src/providers/embeddingProvider.ts.
 * Falls back gracefully (returns null) when no provider is configured.
 */
import type { Database } from "bun:sqlite";
import type { EmbeddingProvider } from "./providers/embeddingProvider.js";
import { llamaCppDim } from "./providers/llamacpp.js";
import { setEmbedding, listMemoryIdsNeedingEmbedding } from "./dao/embeddings.js";
import { scrubForProvider, isEgressScrubFailed } from "./secretsScrubber.js";
import { notPrivateSql } from "./privacy.js";
import { semanticFloor } from "./recall/semanticFloor.js";

export interface LlmConfig {
  provider: string;
}

// Cache — stable within a process lifetime (restart required for config changes)
let _embeddingProviderCache: Promise<EmbeddingProvider> | null = null;

/** Returns the embedding provider, lazily initialised once per process. */
export async function getEmbeddingProvider(): Promise<EmbeddingProvider> {
  if (!_embeddingProviderCache) {
    _embeddingProviderCache = (async () => {
      const [{ loadConfig }, { loadProvider }] = await Promise.all([
        import("./config.js"),
        import("./providers/embeddingProvider.js"),
      ]);
      const cfg = await loadConfig();
      return loadProvider(cfg.embeddings);
    })();
  }
  return _embeddingProviderCache;
}

/** Test seam: use `provider` for embeddings (null restores the configured one). */
export function _setEmbeddingProviderForTesting(provider: EmbeddingProvider | null): void {
  _embeddingProviderCache = provider ? Promise.resolve(provider) : null;
}

/** The LLM provider callLlm will use, or null when settings are unreadable or name no known provider. */
export function getLlmConfig(): LlmConfig | null {
  try {
    const { configuredLlmProvider, getLLMProvider } =
      require("./janitor/providers/index.js") as typeof import("./janitor/providers/index.js");
    return { provider: getLLMProvider(configuredLlmProvider()).name };
  } catch {
    return null;
  }
}

// --- Math utils ---

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    const ai = a[i] as number;
    const bi = b[i] as number;
    dot += ai * bi;
    normA += ai * ai;
    normB += bi * bi;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function vecToBlob(v: Float32Array): Buffer {
  return Buffer.from(v.buffer);
}

export function blobToVec(b: Buffer): Float32Array {
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}

// --- Public API ---

/**
 * Embed text using the configured provider (from config.json embeddings block).
 * Returns null when provider is disabled or the API call fails.
 */
export async function embedText(text: string): Promise<Float32Array | null> {
  try {
    const provider = await getEmbeddingProvider();
    if (!await provider.available()) return null;
    return provider.generate(scrubForProvider(text));
  } catch (e) {
    process.stderr.write(`[embeddings] embedText error: ${e}\n`);
    return null;
  }
}

/**
 * Embed a memory by ID and write the embedding to the memory_embeddings table.
 */
export async function embedMemory(db: Database, id: number): Promise<void> {
  // Private-tagged memories never leave the machine: no vector, no provider call.
  const row = db.query<{ content: string }, [number]>(
    `SELECT content FROM memories WHERE id=? AND ${notPrivateSql()}`
  ).get(id);
  if (!row) return;

  const provider = await getEmbeddingProvider();
  if (!await provider.available()) return;

  const vec = await provider.generate(scrubForProvider(row.content));
  if (!vec) return;

  await setEmbedding(db, id, vecToBlob(vec), provider.model, provider.dim);
}

/**
 * Back-fill: embed all active memories that have no row in memory_embeddings.
 */
export async function backfill(db: Database): Promise<void> {
  const provider = await getEmbeddingProvider();
  if (!await provider.available()) {
    process.stderr.write(`[embeddings] Back-fill skipped: provider '${provider.name}' not available\n`);
    return;
  }

  if (provider.name === "llamacpp") {
    const { retireChangedVectors } = await import("./changedVectors.js");
    await retireChangedVectors(db, provider.model, (text) => provider.generate(text));
  }

  const ids = listMemoryIdsNeedingEmbedding(
    db, provider.model, provider.name === "llamacpp" ? llamaCppDim(provider.model) : provider.dim, 1000);
  process.stderr.write(`[embeddings] Back-filling ${ids.length} memories (model=${provider.model} dim=${provider.dim})...\n`);

  const BATCH = 20;
  let done = 0;
  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = ids.slice(i, i + BATCH);
    await Promise.all(batch.map(async id => {
      const row = db.query<{ content: string }, [number]>(
        `SELECT content FROM memories WHERE id=?`
      ).get(id);
      if (!row) return;
      const vec = await provider.generate(scrubForProvider(row.content));
      if (vec) {
        await setEmbedding(db, id, vecToBlob(vec), provider.model, provider.dim);
        done++;
      }
    }));
    process.stderr.write(`[embeddings] ${Math.min(i + BATCH, ids.length)}/${ids.length} done\n`);
    if (i + BATCH < ids.length) await Bun.sleep(200);
  }
  process.stderr.write(`[embeddings] Back-fill complete: ${done}/${ids.length} embedded\n`);
  if (done > 0) {
    const { rebuildVecIndex } = await import("./vec/index.js");
    rebuildVecIndex(db, { model: provider.model, dim: provider.dim });
  }
  const { backfillRecordEmbeddings } = await import("./collections/embeddings.js");
  const records = await backfillRecordEmbeddings(db);
  if (records > 0) process.stderr.write(`[embeddings] Back-filled ${records} collection records\n`);
}

// --- Semantic similarity search ---

export type SimilarMemory = { id: number; content: string; similarity: number };

/**
 * Memories whose embedding is closest to `text`. With `opts.project`, only that
 * project's memories and globals are candidates, so other projects cannot fill
 * the top N. `minSimilarity` defaults to the model's own floor.
 */
export async function getSimilarMemories(text: string, topN = 5, minSimilarity?: number, opts: { project?: string } = {}): Promise<SimilarMemory[]> {
  const vec = await embedText(text);
  if (!vec) return [];
  const provider = await getEmbeddingProvider();

  const { getDb } = await import("./shared-db.js");
  const db = getDb();
  const model = provider.model;
  const dim = vec.length;
  const threshold = minSimilarity ?? semanticFloor(model);

  const scopeSql = opts.project ? " AND (m.project_scope IS NULL OR m.project_scope = ?)" : "";
  const scopeParams = opts.project ? [opts.project] : [];

  // Fast path: sqlite-vec vec0 KNN. Over-fetch so post-filtering on status and
  // threshold still yields topN. Falls through to brute force when the index is
  // unavailable or empty (e.g. a DB that predates the vec backfill).
  const { getCapabilities } = await import("./extensions.js");
  if (getCapabilities().vec) {
    const { knnVec } = await import("./vec/index.js");
    const hits = knnVec(db, vecToBlob(vec), Math.max(topN * 4, topN + 10));
    if (hits.length > 0) {
      const byId = new Map(hits.map(h => [h.id, h.similarity]));
      const ids = hits.map(h => h.id);
      const placeholders = ids.map(() => "?").join(",");
      const rows = db.query<{ id: number; content: string }, Array<number | string>>(
        `SELECT m.id, m.content FROM memories m
         JOIN memory_embeddings e ON e.memory_id = m.id
         WHERE m.status='active' AND m.id IN (${placeholders}) AND e.model = ? AND e.dim = ?${scopeSql}`
      ).all(...ids, model, dim, ...scopeParams);
      if (rows.length > 0) {
        return rows
          .map(row => ({ id: row.id, content: row.content, similarity: byId.get(row.id) ?? 0 }))
          .filter(r => r.similarity >= threshold)
          .sort((a, b) => b.similarity - a.similarity)
          .slice(0, topN);
      }
    }
  }

  // Brute-force JS cosine fallback.
  const rows = db.query<{ id: number; content: string; embedding: Buffer }, Array<number | string>>(
    `SELECT m.id, m.content, e.embedding
     FROM memories m JOIN memory_embeddings e ON e.memory_id = m.id
     WHERE m.status = 'active' AND e.model = ? AND e.dim = ?${scopeSql}`
  ).all(model, dim, ...scopeParams);

  return rows
    .map(row => ({ id: row.id, content: row.content, similarity: cosineSimilarity(vec, blobToVec(row.embedding)) }))
    .filter(r => r.similarity >= threshold)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topN);
}

// --- Relation classification ---

type AutoRelationType = "supports" | "contradicts" | "refines" | "related_to";

const CLASSIFY_PROMPT = `You are a memory relation classifier. Given two facts (A and B), respond with exactly ONE word:
- "supports" — B reinforces or agrees with A
- "contradicts" — B conflicts with or contradicts A
- "refines" — B adds detail or nuance to A
- "related_to" — B is on the same topic but no clear support/conflict/refinement
- "none" — B has no meaningful relation to A

Respond with exactly one of: supports, contradicts, refines, related_to, none`;

const VALID_RELATIONS = new Set<string>(["supports", "contradicts", "refines", "related_to"]);

/** One system + user exchange with the configured LLM. Returns null when the call fails or is empty. */
export async function callLlm(
  cfg: LlmConfig,
  userMessage: string,
  options?: { systemPrompt?: string; maxTokens?: number; raw?: boolean },
): Promise<string | null> {
  try {
    const { getLLMProvider } = await import("./janitor/providers/index.js");
    const { content } = await getLLMProvider(cfg.provider).chat({
      messages: [
        { role: "system", content: options?.systemPrompt ?? CLASSIFY_PROMPT },
        // Secrets and personal data never reach the provider (classifyRelation pre-scrubs; extraction does not).
        { role: "user", content: scrubForProvider(userMessage) },
      ],
      maxTokens: options?.maxTokens ?? 10,
    });
    const text = content.trim();
    if (!text) return null;
    return options?.raw ? text : text.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Classify the relation between two memory strings using a lightweight LLM call.
 * Returns null if no LLM provider configured or call fails.
 */
export async function classifyRelation(a: string, b: string): Promise<AutoRelationType | null> {
  const cfg = getLlmConfig();
  if (!cfg) return null;

  // Egress: never send raw memory text. If scrubbing fails for either side,
  // skip the call entirely (no stub-vs-text classification is meaningful).
  const safeA = scrubForProvider(a);
  const safeB = scrubForProvider(b);
  if (isEgressScrubFailed(safeA) || isEgressScrubFailed(safeB)) return null;
  const userMessage = `Memory A: ${safeA}\n\nMemory B: ${safeB}`;
  const raw = await callLlm(cfg, userMessage);
  if (!raw || !VALID_RELATIONS.has(raw)) return null;
  return raw as AutoRelationType;
}

// CLI: bun embeddings.ts --backfill
if (import.meta.main) {
  void (async () => {
    const args = process.argv.slice(2);
    if (args.includes("--backfill")) {
      const { getDb } = await import("./shared-db.js");
      const db = getDb();
      await backfill(db);
    } else {
      process.stderr.write("Usage: bun embeddings.ts --backfill\n");
    }
  })();
}

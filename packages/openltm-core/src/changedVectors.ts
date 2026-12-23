/**
 * changedVectors.ts — notice that the embedding server now returns different
 * vectors under the same model name, and queue the old ones for a rebuild.
 *
 * Rows are stamped with the model and size only. Restarting llama-server with
 * another --pooling keeps both, yet the old and new vectors are not comparable.
 * So embed a few already stored memories again and compare: the same setup
 * returns the same vector (0.9999 measured), while bge-m3 with mean and with
 * cls pooling differ (0.66-0.89).
 */
import type { Database } from "bun:sqlite";
import { cosineSimilarity, blobToVec } from "./embeddings.js";
import { writeQueue } from "./lib/writeQueue.js";
import { notPrivateSql } from "./privacy.js";
import { scrubForProvider } from "./secretsScrubber.js";

const SAME_SETUP_MIN_SIMILARITY = 0.95;
const SAMPLES = 3;

/** The stamp of a vector waiting for its rebuild. It matches no model, so search skips it and the backfills redo it. */
export const oldSetupStamp = (model: string): string => `${model} (old setup)`;

/**
 * Restamp every vector of `model` when none of the sampled ones can be
 * reproduced. The oldest are sampled, because newer ones may already come from
 * the new setup. One match is enough to keep all: a single memory can differ
 * because its text was edited. Returns true when vectors were restamped.
 */
export async function retireChangedVectors(
  db: Database,
  model: string,
  embed: (text: string) => Promise<Float32Array | null>,
): Promise<boolean> {
  const rows = db.query<{ content: string; embedding: Buffer }, [string, number]>(
    `SELECT m.content, e.embedding FROM memory_embeddings e JOIN memories m ON m.id = e.memory_id
      WHERE e.model = ? AND m.status = 'active' AND ${notPrivateSql("m.id")}
      ORDER BY e.created_at, e.memory_id LIMIT ?`,
  ).all(model, SAMPLES);

  let changed = 0;
  for (const row of rows) {
    const now = await embed(scrubForProvider(row.content));
    if (!now) continue;
    if (cosineSimilarity(now, blobToVec(row.embedding)) >= SAME_SETUP_MIN_SIMILARITY) return false;
    changed++;
  }
  if (changed === 0) return false;

  await writeQueue.enqueue(() => {
    db.run("UPDATE memory_embeddings SET model = ? WHERE model = ?", [oldSetupStamp(model), model]);
    if (hasRecords(db)) db.run("UPDATE records SET embedding_model = ? WHERE embedding_model = ?", [oldSetupStamp(model), model]);
  }, db);
  process.stderr.write(`[embeddings] The server returns different vectors for ${model} than before: rebuilding the stored ones\n`);
  return true;
}

/** True while collection records still wait for their rebuild, also after an interrupted run. */
export function hasRetiredRecords(db: Database, model: string): boolean {
  return hasRecords(db) && db.query("SELECT 1 FROM records WHERE embedding_model = ? AND status = 'active' LIMIT 1").get(oldSetupStamp(model)) !== null;
}

/** False on a database from before migration 033. */
function hasRecords(db: Database): boolean {
  return db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'records'").get() !== null;
}

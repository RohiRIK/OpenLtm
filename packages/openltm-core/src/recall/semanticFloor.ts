/**
 * recall/semanticFloor.ts — how similar a vector must be to count as a match.
 *
 * Each embedding model spreads its cosine scores differently, so one floor does
 * not fit all. With bge-m3, right answers asked in other words often score
 * 0.44-0.50, and the general floor dropped them (docs/19-built-in-memory.md).
 * Other models keep the general floor: lowering it for all-MiniLM-L6-v2 made
 * LoCoMo results worse.
 */
export const SEMANTIC_FLOOR = 0.5;
export const BGE_M3_SEMANTIC_FLOOR = 0.4;

/** Lowest cosine similarity a semantic hit needs. Matches names like `bge-m3:latest` and `BAAI/bge-m3` too. */
export function semanticFloor(model: string): number {
  return /(^|\/)bge-m3(?![a-z0-9])/i.test(model) ? BGE_M3_SEMANTIC_FLOOR : SEMANTIC_FLOOR;
}

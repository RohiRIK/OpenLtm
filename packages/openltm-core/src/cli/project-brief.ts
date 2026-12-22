import { getDb } from "../shared-db.js";
import { notPrivateSql } from "../privacy.js";
import { scopeName } from "../project.js";
import { scrubForEgress } from "../secretsScrubber.js";

interface ContextRow { id: number; type: "goal" | "progress"; content: string; updatedAt: string }
interface MemoryRow {
  id: number; content: string; updatedAt: string; stale: number; conflictsWith: number | null;
}

function excerpt(text: string): string {
  const compact = scrubForEgress(text).replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  const points = Array.from(compact);
  return points.length > 220 ? points.slice(0, 219).join("") + "…" : compact;
}

/** A local, bounded view of saved context, not a synthesis or a source of authority. */
export function getProjectBrief(project: string) {
  const db = getDb();
  const scope = scopeName(project);
  if (!scope) throw new Error("Project scope must not be blank");
  return db.transaction(() => {
    const context = db.query<ContextRow, [string]>(`
      WITH ranked AS (
        SELECT id, type, content, created_at AS updatedAt,
               row_number() OVER (PARTITION BY type ORDER BY created_at DESC, id DESC) AS rank
        FROM context_items
        WHERE project_name = ? AND status = 'active' AND memory_id IS NULL
          AND type IN ('goal', 'progress')
      )
      SELECT id, type, content, updatedAt FROM ranked WHERE rank = 1
      ORDER BY CASE type WHEN 'goal' THEN 0 ELSE 1 END
    `).all(scope);
    const memories = db.query<MemoryRow, [string]>(`
      WITH visible AS (
        SELECT m.id, m.content, m.last_confirmed_at AS updatedAt, m.importance,
               (m.stale_flagged_at IS NOT NULL) AS stale
        FROM memories m
        WHERE m.project_scope = ? AND m.status = 'active' AND m.hidden = 0
          AND m.workspace_id IS NULL AND m.agent_id IS NULL AND ${notPrivateSql("m.id")}
      ), annotated AS (
        SELECT v.*, (
          SELECT min(peer.id)
          FROM memory_relations edge
          JOIN visible peer ON peer.id = CASE WHEN edge.source_memory_id = v.id
            THEN edge.target_memory_id ELSE edge.source_memory_id END
          WHERE edge.relationship_type = 'contradicts' AND peer.id <> v.id
            AND (edge.source_memory_id = v.id OR edge.target_memory_id = v.id)
        ) AS conflictsWith
        FROM visible v
      ), ranked AS (
        SELECT *, row_number() OVER (
          PARTITION BY (stale = 1 OR conflictsWith IS NOT NULL)
          ORDER BY importance DESC, updatedAt DESC, id DESC
        ) AS rank
        FROM annotated
      )
      SELECT id, content, updatedAt, stale, conflictsWith FROM ranked
      WHERE (stale = 0 AND conflictsWith IS NULL AND rank <= 3)
         OR ((stale = 1 OR conflictsWith IS NOT NULL) AND rank <= 2)
      ORDER BY (stale = 1 OR conflictsWith IS NOT NULL), rank
    `).all(scope);
    const entry = (m: MemoryRow) => ({
      ref: `memory:${m.id}`, excerpt: excerpt(m.content), updatedAt: m.updatedAt,
    });
    return {
      project: excerpt(scope),
      now: context.map(c => ({
        ref: `context:${c.id}`, kind: c.type, excerpt: excerpt(c.content), updatedAt: c.updatedAt,
      })),
      saved: memories.filter(m => !m.stale && m.conflictsWith === null).map(entry),
      review: memories.filter(m => m.stale || m.conflictsWith !== null).map(m => ({
        ref: `memory:${m.id}`,
        status: m.conflictsWith !== null ? "conflict" : "stale",
        ...(m.conflictsWith !== null ? { relatedRef: `memory:${m.conflictsWith}` } : {}),
      })),
    };
  })();
}

export function renderProjectBrief(brief: ReturnType<typeof getProjectBrief>): string {
  const section = (label: string, rows: string[]) =>
    [label, ...(rows.length ? rows : ["  (none)"])];
  return [
    `Project brief: ${brief.project}`,
    ...section("Now (saved context)", brief.now.map(r => `  [${r.ref}] ${r.kind}: ${r.excerpt}`)),
    ...section("Saved memory", brief.saved.map(r => `  [${r.ref}] ${r.excerpt}`)),
    ...section("Verify before relying", brief.review.map(r =>
      `  [${r.ref}] ${r.status}${r.relatedRef ? ` with [${r.relatedRef}]` : ""}`)),
  ].join("\n");
}

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import ImportanceStars from "@/components/ImportanceStars";
import { nodeColor } from "@/lib/nodeColors";
import { relationWords } from "@/lib/relationWords";
import { cn } from "@/lib/utils";
import type { MemoryDetail, MemoryRelation, RelevanceSignal, SimilarResult } from "@/lib/types";
import { SectionLabel, ConfidenceBar, TagChip, MetaRow, RelativeTime, PanelButton } from "./shared";

const LONG_TEXT = 120;

function MemoryLine({ label, note, color, onClick }: { label: string; note?: string; color?: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-2.5 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-[var(--bg-tertiary)]"
    >
      {color && <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />}
      <span className="line-clamp-3 min-w-0 flex-1">{label}</span>
      {note && <span className="shrink-0 text-xs leading-5 text-muted-foreground">{note}</span>}
    </button>
  );
}

function Relations({ node, onOpen }: { node: MemoryDetail; onOpen: (id: number) => void }) {
  if (!node.relations.length) return <p className="text-sm text-muted-foreground">Not linked to anything yet.</p>;
  const groups = new Map<string, MemoryRelation[]>();
  for (const r of node.relations) {
    const words = relationWords(r.type, r.direction);
    groups.set(words, [...(groups.get(words) ?? []), r]);
  }
  return [...groups].map(([words, relations]) => (
    <div key={words}>
      <SectionLabel>{words}</SectionLabel>
      {relations.map((r) => (
        <MemoryLine
          key={r.relation_id}
          label={r.label}
          color={nodeColor(r.category)}
          note={r.project_scope === node.project_scope ? undefined : r.project_scope?.split("/").pop() ?? "Every project"}
          onClick={() => onOpen(r.related_id)}
        />
      ))}
    </div>
  ));
}

/** Memories with a close meaning. Needs vector search, so it stays out of the way without it. */
function Similar({ node, onOpen }: { node: MemoryDetail; onOpen: (id: number) => void }) {
  const [results, setResults] = useState<SimilarResult[]>([]);
  useEffect(() => {
    let alive = true;
    api.findSimilar(node.id, 5).then((r) => { if (alive) setResults(r); }).catch(() => {});
    return () => { alive = false; };
  }, [node.id]);

  const linked = new Set(node.relations.map((r) => r.related_id));
  const rest = results.filter((r) => !linked.has(r.id));
  if (!rest.length) return null;
  return (
    <div>
      <SectionLabel>Similar, not linked</SectionLabel>
      {rest.map((r) => (
        <MemoryLine key={r.id} label={r.content} note={`${Math.round(r.similarity * 100)}%`} onClick={() => onOpen(r.id)} />
      ))}
    </div>
  );
}

export function MemoryPanel({ node, onRelationClick, onShowOnMap, onUpdated }: {
  node: MemoryDetail;
  onRelationClick: (id: number) => void;
  onShowOnMap?: () => void;
  onUpdated: () => void;
}) {
  const [editMode, setEditMode] = useState(false);
  const [editContent, setEditContent] = useState(node.content);
  const [editTags, setEditTags] = useState(node.tags.join(", "));
  const [editImportance, setEditImportance] = useState(node.importance);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signal, setSignal] = useState<RelevanceSignal | null>(node.relevance_signal ?? null);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const tags = editTags.split(",").map(t => t.trim()).filter(Boolean);
      await api.updateMemory(node.id, { content: editContent, tags, importance: editImportance });
      setEditMode(false);
      onUpdated();
    } catch {
      setError("Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit() {
    setEditContent(node.content);
    setEditTags(node.tags.join(", "));
    setEditImportance(node.importance);
    setError(null);
    setEditMode(true);
  }

  async function rate(value: RelevanceSignal) {
    const previous = signal;
    const next = previous === value ? null : value;
    setSignal(next);
    setError(null);
    try {
      await api.setRelevance(node.id, next);
    } catch {
      setSignal(previous);
      setError("Could not save your rating.");
    }
  }

  if (editMode) {
    return (
      <div className="space-y-4">
        <div>
          <SectionLabel>Content</SectionLabel>
          <textarea
            value={editContent}
            onChange={e => setEditContent(e.target.value)}
            rows={6}
            className="w-full text-sm text-foreground bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg p-3 resize-y focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div>
          <SectionLabel>Tags (comma-separated)</SectionLabel>
          <input
            value={editTags}
            onChange={e => setEditTags(e.target.value)}
            className="w-full text-sm text-foreground bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div>
          <SectionLabel>Importance (1–5)</SectionLabel>
          <div className="flex gap-1">
            {[1,2,3,4,5].map(n => (
              <button
                key={n}
                aria-label={`Importance ${n}`}
                aria-pressed={editImportance === n}
                onClick={() => setEditImportance(n)}
                className={`w-8 h-8 rounded-md text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-ring ${editImportance >= n ? "text-yellow-400" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
              >
                ★
              </button>
            ))}
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button
            onClick={() => void handleSave()}
            disabled={saving}
            className="flex-1 py-2 text-sm bg-primary hover:bg-primary/90 text-primary-foreground rounded-md transition-colors disabled:opacity-50 font-medium"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          <button
            onClick={() => setEditMode(false)}
            className="flex-1 py-2 text-sm bg-[var(--bg-tertiary)] text-foreground rounded-md transition-colors font-medium"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", node.content.length > LONG_TEXT ? "text-sm leading-relaxed" : "text-lg font-semibold leading-snug")}>
          {node.content}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {node.project_scope ? (
            <Link href={`/projects/${encodeURIComponent(node.project_scope)}`} className="hover:text-[var(--accent)]">
              {node.project_scope.split("/").pop()}
            </Link>
          ) : "Every project"}
          {" · "}
          {node.importance >= 5 ? "Always kept" : "Fades if unused"}
        </p>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <PanelButton pressed={signal === "works"} onClick={() => void rate("works")}>Helpful</PanelButton>
        <PanelButton pressed={signal === "doesnt"} onClick={() => void rate("doesnt")}>Not helpful</PanelButton>
        <PanelButton onClick={startEdit}>Edit</PanelButton>
        {onShowOnMap && <PanelButton onClick={onShowOnMap}>Show on map</PanelButton>}
      </div>

      <Relations node={node} onOpen={onRelationClick} />
      <Similar node={node} onOpen={onRelationClick} />

      <details>
        <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">More details</summary>
        <div className="mt-3 space-y-4">
          {node.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {node.tags.map(t => <TagChip key={t} name={t} />)}
            </div>
          )}
          <div>
            <SectionLabel>Confidence</SectionLabel>
            <ConfidenceBar v={node.confidence} />
          </div>
          <div>
            <MetaRow label="Importance"><ImportanceStars n={node.importance} /></MetaRow>
            <MetaRow label="Confirmed">{node.confirm_count}×</MetaRow>
            {node.source && <MetaRow label="Source">{node.source}</MetaRow>}
            <MetaRow label="Last confirmed"><RelativeTime iso={node.last_confirmed_at} /></MetaRow>
            <MetaRow label="Created"><RelativeTime iso={node.created_at} /></MetaRow>
            {node.dedup_key && (
              <MetaRow label="Dedup key"><code className="break-all">{node.dedup_key}</code></MetaRow>
            )}
          </div>
        </div>
      </details>
    </div>
  );
}

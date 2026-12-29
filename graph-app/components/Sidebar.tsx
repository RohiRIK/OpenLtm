"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { api } from "@/lib/api";
import { nodeColor } from "@/lib/nodeColors";
import { capitalize } from "@/lib/relationWords";
import type { ContextNode, GraphNode, MemoryDetail, ReasoningResult } from "@/lib/types";

import { MemoryPanel } from "./inspector/MemoryPanel";
import { ContextPanel } from "./inspector/ContextPanel";
import { ReasoningPanel } from "./inspector/ReasoningPanel";
import { PanelButton } from "./inspector/shared";

interface Props {
  node: GraphNode | null;
  onClose: () => void;
  /** Opens a linked memory in place. Without it, links lead to the map. */
  onRelationClick?: (id: number) => void;
  onUpdated?: () => void;
}

/** The side panel for one item. The parent decides its width. */
export default function Sidebar({ node, onClose, onRelationClick, onUpdated }: Props) {
  if (!node) return null;
  // A new key per item resets edits and loaded details.
  return <Panel key={node.id} node={node} onClose={onClose} onRelationClick={onRelationClick} onUpdated={onUpdated} />;
}

function Panel({ node, onClose, onRelationClick, onUpdated }: Props & { node: GraphNode }) {
  const router = useRouter();
  const [detail, setDetail] = useState<MemoryDetail | null>(null);
  const [reasoning, setReasoning] = useState<ReasoningResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isContext = "is_context" in node;
  const isMemory = !isContext;

  const load = useCallback(async () => {
    try { setDetail(await api.memory(node.id)); }
    catch { setError("Could not load this memory."); }
  }, [node.id]);
  useEffect(() => { if (isMemory) void load(); }, [isMemory, load]);

  const showOnMap = (id: number): void => router.push(`/graph?memory=${id}`);
  const openMemory = onRelationClick ?? showOnMap;

  async function run(action: () => Promise<void>, failure: string): Promise<void> {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch { setError(failure); }
    finally { setBusy(false); }
  }

  function remove(): void {
    const what = isContext ? "context item" : "memory";
    if (!confirm(`Delete this ${what}?\n\n"${node.label.substring(0, 60)}"\n\nThis cannot be undone.`)) return;
    void run(async () => {
      await (isContext ? api.deleteContextItem(node.id) : api.deleteMemory(node.id));
      onClose();
      onUpdated?.();
    }, `Could not delete this ${what}.`);
  }

  return (
    <aside aria-label="Details" data-testid="sidebar" className="flex h-full w-full flex-col border-l border-[var(--border)] bg-[var(--bg-secondary)]">
      <div className="flex items-center justify-between px-5 pb-2 pt-4">
        <span className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: nodeColor(node.category) }} />
          {capitalize(node.category)}
        </span>
        <button onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 pb-6">
        {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
        {isContext && <ContextPanel node={node as ContextNode} />}
        {isMemory && !detail && !error && <p className="text-sm text-[var(--text-muted)]">Loading…</p>}
        {detail && (
          <MemoryPanel
            node={detail}
            onRelationClick={openMemory}
            onShowOnMap={onRelationClick ? undefined : () => showOnMap(node.id)}
            onUpdated={() => { void load(); onUpdated?.(); }}
          />
        )}
        {reasoning && <div className="mt-6"><ReasoningPanel result={reasoning} onNodeClick={openMemory} /></div>}
        {(isContext || detail) && (
          <div className="mt-6 flex gap-2 border-t border-[var(--border)] pt-4">
            {isMemory && (
              <PanelButton
                disabled={busy}
                pressed={reasoning !== null}
                onClick={() => reasoning
                  ? setReasoning(null)
                  : void run(async () => setReasoning(await api.reasoning(node.id, 2)), "Could not trace the links.")}
              >
                Trace links
              </PanelButton>
            )}
            <PanelButton disabled={busy} onClick={remove}>Delete</PanelButton>
          </div>
        )}
      </div>
    </aside>
  );
}

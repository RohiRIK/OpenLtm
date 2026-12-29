"use client";

import { useState } from "react";
import Link from "next/link";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { KindDot, Note, Rows, Section } from "@/components/Page";
import { api } from "@/lib/api";
import type { MemoryNode, ProjectDetail, RelevanceSignal } from "@/lib/types";
import { cn } from "@/lib/utils";

const VISIBLE = 8;

/** The project's most important memories. Each one opens, and can be rated in place. */
export default function ProjectRelevance({ detail, selectedId, onSelect, onRated }: {
  detail: ProjectDetail;
  selectedId: number | null;
  onSelect: (memory: MemoryNode) => void;
  onRated: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const top = [...detail.memories].sort((a, b) => b.importance - a.importance).slice(0, VISIBLE);

  async function rate(memory: MemoryNode, signal: RelevanceSignal): Promise<void> {
    setError(null);
    try {
      await api.setRelevance(memory.id, memory.relevance_signal === signal ? null : signal);
      onRated();
    } catch {
      setError("Could not save your rating.");
    }
  }

  return (
    <Section
      title="Most important memories"
      note="Rate what helps you. Your agents favor helpful memories."
      aside={detail.memories.length > 0 && (
        <Link href={`/projects/${encodeURIComponent(detail.name)}/memories`} className="text-[var(--accent)] hover:underline">
          See all {detail.memories.length}
        </Link>
      )}
    >
      {error && <div className="mb-3"><Note alert>{error}</Note></div>}
      {top.length === 0 ? <Note>No memories in this project yet.</Note> : (
        <Rows>
          {top.map((m) => (
            <li key={m.id} className={cn("flex items-center gap-1 pr-3 transition-colors hover:bg-[var(--bg-tertiary)]", selectedId === m.id && "bg-[var(--bg-tertiary)]")}>
              <button type="button" onClick={() => onSelect(m)} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left text-sm">
                <KindDot kind={m.category} />
                <span className="truncate" title={m.content}>{m.label || m.content}</span>
              </button>
              <Rate label="Helpful" on={m.relevance_signal === "works"} icon={ThumbsUp} onClick={() => void rate(m, "works")} />
              <Rate label="Not helpful" on={m.relevance_signal === "doesnt"} icon={ThumbsDown} onClick={() => void rate(m, "doesnt")} />
            </li>
          ))}
        </Rows>
      )}
    </Section>
  );
}

function Rate({ label, on, icon: Icon, onClick }: { label: string; on: boolean; icon: typeof ThumbsUp; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={onClick}
      className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors", on ? "text-[var(--accent)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]")}
    >
      <Icon className="h-4 w-4" fill={on ? "currentColor" : "none"} />
    </button>
  );
}

"use client";

import { useMemo } from "react";
import { KindDot } from "@/components/Page";
import { capitalize } from "@/lib/relationWords";
import type { MemoryNode } from "@/lib/types";
import { cn } from "@/lib/utils";

const ORDER = ["architecture", "constraint", "gotcha", "pattern", "workflow", "preference"];

/** The memories of a project in one column per kind, most important first. */
export default function ProjectBoardView({ memories, selectedId, onSelect }: {
  memories: MemoryNode[];
  selectedId: number | null;
  onSelect: (memory: MemoryNode) => void;
}) {
  const columns = useMemo(() => {
    const kinds = [...new Set([...ORDER, ...memories.map((m) => m.category)])];
    return kinds
      .map((kind) => ({
        kind,
        items: memories.filter((m) => m.category === kind).sort((a, b) => b.importance - a.importance),
      }))
      .filter(({ items }) => items.length > 0);
  }, [memories]);

  return (
    <div className="flex items-start gap-3 overflow-x-auto pb-3">
      {columns.map(({ kind, items }) => (
        <section key={kind} aria-label={capitalize(kind)} className="w-64 shrink-0 rounded-lg bg-[var(--bg-secondary)] p-2">
          <h2 className="flex items-center gap-2 px-2 py-1.5 text-sm">
            <KindDot kind={kind} />
            {capitalize(kind)}
            <span className="ml-auto tabular-nums text-[var(--text-muted)]">{items.length}</span>
          </h2>
          <ul className="space-y-1">
            {items.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  aria-pressed={selectedId === m.id}
                  onClick={() => onSelect(m)}
                  className={cn("w-full rounded-lg px-2 py-2 text-left text-sm leading-relaxed transition-colors hover:bg-[var(--bg-tertiary)]", selectedId === m.id && "bg-[var(--bg-tertiary)]")}
                >
                  <span className="line-clamp-4 [overflow-wrap:anywhere]">{m.content}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

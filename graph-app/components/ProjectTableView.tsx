"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { KindDot } from "@/components/Page";
import { capitalize } from "@/lib/relationWords";
import { ago, parseTime } from "@/lib/time";
import type { MemoryNode } from "@/lib/types";
import { cn } from "@/lib/utils";

type SortKey = "content" | "category" | "importance" | "confidence" | "created_at";

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: "content", label: "Memory", className: "w-full" },
  { key: "category", label: "Kind" },
  { key: "importance", label: "Importance", className: "hidden @md:table-cell" },
  { key: "confidence", label: "Confidence", className: "hidden @2xl:table-cell" },
  { key: "created_at", label: "Saved", className: "hidden @3xl:table-cell" },
];

/** Every memory of a project. A click opens one; J and K, or the arrows once one is open, move between them. */
export default function ProjectTableView({ memories, selectedId, onSelect }: {
  memories: MemoryNode[];
  selectedId: number | null;
  onSelect: (memory: MemoryNode) => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("importance");
  const [ascending, setAscending] = useState(false);
  const selectedRow = useRef<HTMLTableRowElement>(null);

  const sorted = useMemo(() => {
    const direction = ascending ? 1 : -1;
    return [...memories].sort((a, b) => (a[sortKey] < b[sortKey] ? -direction : a[sortKey] > b[sortKey] ? direction : 0));
  }, [memories, sortKey, ascending]);

  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [role=dialog]")) return;
      const index = sorted.findIndex((m) => m.id === selectedId);
      const down = e.key === "j" || (e.key === "ArrowDown" && index >= 0);
      const up = e.key === "k" || (e.key === "ArrowUp" && index >= 0);
      const next = down ? sorted[index + 1] : up ? sorted[index - 1] : undefined;
      if (!next) return;
      e.preventDefault();
      onSelect(next);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sorted, selectedId, onSelect]);

  useEffect(() => { selectedRow.current?.scrollIntoView({ block: "nearest" }); }, [selectedId]);

  function sortBy(key: SortKey): void {
    setAscending(sortKey === key ? !ascending : key === "content" || key === "category");
    setSortKey(key);
  }

  return (
    <div className="@container overflow-x-auto rounded-lg bg-[var(--bg-secondary)]">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]">
            {COLUMNS.map(({ key, label, className }) => (
              <th key={key} aria-sort={sortKey === key ? (ascending ? "ascending" : "descending") : undefined} className={cn("p-0 font-normal", className)}>
                <button type="button" onClick={() => sortBy(key)} className="flex h-10 items-center gap-1 whitespace-nowrap px-4 hover:text-[var(--text-primary)]">
                  {label}
                  <span aria-hidden className="w-3 text-[var(--accent)]">{sortKey === key && (ascending ? "↑" : "↓")}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {sorted.map((m) => (
            <tr
              key={m.id}
              ref={selectedId === m.id ? selectedRow : undefined}
              onClick={() => onSelect(m)}
              className={cn("cursor-pointer transition-colors hover:bg-[var(--bg-tertiary)]", selectedId === m.id && "bg-[var(--bg-tertiary)]")}
            >
              <td className="px-4 py-3">
                <button type="button" aria-pressed={selectedId === m.id} className="line-clamp-2 min-w-40 text-left [overflow-wrap:anywhere]" title={m.content}>
                  {m.content}
                </button>
                {m.tags.length > 0 && <span className="mt-0.5 block text-xs text-[var(--text-muted)]">{m.tags.join(", ")}</span>}
              </td>
              <td className="whitespace-nowrap px-4 py-3">
                <span className="flex items-center gap-2"><KindDot kind={m.category} />{capitalize(m.category)}</span>
              </td>
              <td className="hidden whitespace-nowrap px-4 py-3 tabular-nums @md:table-cell">{m.importance} of 5</td>
              <td className="hidden whitespace-nowrap px-4 py-3 tabular-nums @2xl:table-cell">{Math.round(m.confidence * 100)}%</td>
              <td className="hidden whitespace-nowrap px-4 py-3 text-[var(--text-muted)] @3xl:table-cell" title={parseTime(m.created_at).toLocaleString()}>{ago(m.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Search } from "lucide-react";
import { Chip, Note, Page, PanelSlot } from "@/components/Page";
import ProjectBoardView from "@/components/ProjectBoardView";
import ProjectTableView from "@/components/ProjectTableView";
import Sidebar from "@/components/Sidebar";
import { capitalize } from "@/lib/relationWords";
import type { MemoryNode } from "@/lib/types";
import { useEscape } from "@/lib/useEscape";
import { useProject } from "@/lib/useProject";
import { count } from "@/lib/words";

type View = "table" | "board";

export default function ProjectMemoriesPage() {
  const { name } = useParams<{ name: string }>();
  const { detail, failed, reload } = useProject(decodeURIComponent(name));
  const [selected, setSelected] = useState<MemoryNode | null>(null);
  const [view, setView] = useState<View>("table");
  const [kind, setKind] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const all = useMemo(() => detail?.memories ?? [], [detail]);
  const kinds = useMemo(() => [...new Set(all.map((m) => m.category))].sort(), [all]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((m) =>
      (!kind || m.category === kind) &&
      (!q || m.content.toLowerCase().includes(q) || m.tags.some((t) => t.toLowerCase().includes(q))),
    );
  }, [all, kind, query]);

  useEscape(() => setSelected(null));

  return (
    <div className="relative flex h-full overflow-hidden">
      <Page
        title="Memories"
        className="max-w-6xl space-y-4"
        summary={detail && (shown.length === all.length ? count(all.length, "memory", "memories") : `${shown.length} of ${all.length} shown`)}
        actions={
          <>
            <label className="flex h-9 w-56 items-center gap-2 rounded-lg bg-[var(--bg-secondary)] px-3 focus-within:ring-2 focus-within:ring-[var(--accent)]">
              <Search aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find in this project"
                aria-label="Find in this project"
                className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
              />
            </label>
            <div role="group" aria-label="View" className="flex gap-1">
              <Chip pressed={view === "table"} onClick={() => setView("table")}>Table</Chip>
              <Chip pressed={view === "board"} onClick={() => setView("board")}>Board</Chip>
            </div>
          </>
        }
      >
        {failed && <Note alert>Could not load this project. Reload the page to try again.</Note>}
        {!failed && !detail && <Note>Loading…</Note>}
        {detail && (
          <>
            <div role="group" aria-label="Show one kind of memory" className="flex flex-wrap gap-1">
              <Chip pressed={kind === null} onClick={() => setKind(null)}>All</Chip>
              {kinds.map((k) => (
                <Chip key={k} kind={k} pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>{capitalize(k)}</Chip>
              ))}
            </div>
            {shown.length === 0 ? (
              <Note>{all.length === 0 ? "No memories in this project yet." : "No memory matches."}</Note>
            ) : view === "table" ? (
              <ProjectTableView memories={shown} selectedId={selected?.id ?? null} onSelect={setSelected} />
            ) : (
              <ProjectBoardView memories={shown} selectedId={selected?.id ?? null} onSelect={setSelected} />
            )}
          </>
        )}
      </Page>
      {selected && (
        <PanelSlot>
          <Sidebar node={selected} onClose={() => setSelected(null)} onUpdated={reload} />
        </PanelSlot>
      )}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Chip, KindDot, Note, Page, PanelSlot, Rows } from "@/components/Page";
import Sidebar from "@/components/Sidebar";
import { parseTime } from "@/lib/time";
import type { MemoryNode } from "@/lib/types";
import { useEscape } from "@/lib/useEscape";
import { useProject } from "@/lib/useProject";
import { cn } from "@/lib/utils";
import { count } from "@/lib/words";

interface Entry { key: string; what: string; at: Date; memory: MemoryNode }

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: Infinity, label: "All" },
] as const;
const DAY_MS = 86_400_000;
const PAGE_SIZE = 100;

/** The dates a memory keeps: when it was saved, last confirmed and last rated. */
function entries(memories: MemoryNode[]): Entry[] {
  return memories
    .flatMap((memory) => {
      const events: [string, string | null | undefined][] = [["Saved", memory.created_at]];
      if (memory.confirm_count > 0 && memory.last_confirmed_at !== memory.created_at) events.push(["Confirmed", memory.last_confirmed_at]);
      if (memory.relevance_signal) events.push([memory.relevance_signal === "works" ? "Rated helpful" : "Rated not helpful", memory.relevance_signal_at]);
      return events.flatMap(([what, at]) => (at ? [{ key: `${memory.id}-${what}`, what, at: parseTime(at), memory }] : []));
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

function dayName(day: Date): string {
  const today = new Date();
  if (day.toDateString() === today.toDateString()) return "Today";
  if (day.toDateString() === new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).toDateString()) return "Yesterday";
  return day.toLocaleDateString("en", {
    weekday: "long", month: "long", day: "numeric",
    year: day.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
}

export default function ProjectTimelinePage() {
  const { name } = useParams<{ name: string }>();
  const { detail, failed, reload } = useProject(decodeURIComponent(name));
  const [selected, setSelected] = useState<MemoryNode | null>(null);
  const [days, setDays] = useState<number>(30);
  const [limit, setLimit] = useState(PAGE_SIZE);
  useEscape(() => setSelected(null));

  const all = useMemo(() => entries(detail?.memories ?? []), [detail]);
  const inRange = useMemo(() => all.filter((e) => Date.now() - e.at.getTime() <= days * DAY_MS), [all, days]);
  const byDay = useMemo(() => {
    const groups = new Map<string, Entry[]>();
    for (const e of inRange.slice(0, limit)) {
      const key = e.at.toDateString();
      groups.set(key, [...(groups.get(key) ?? []), e]);
    }
    return [...groups.values()];
  }, [inRange, limit]);

  return (
    <div className="relative flex h-full overflow-hidden">
      <Page
        title="Timeline"
        className="space-y-6"
        summary={detail && count(inRange.length, "change")}
        actions={
          <div role="group" aria-label="Time range" className="flex gap-1">
            {RANGES.map((r) => (
              <Chip key={r.label} pressed={days === r.days} onClick={() => { setDays(r.days); setLimit(PAGE_SIZE); }}>{r.label}</Chip>
            ))}
          </div>
        }
      >
        {failed && <Note alert>Could not load this project. Reload the page to try again.</Note>}
        {!failed && !detail && <Note>Loading…</Note>}
        {detail && inRange.length === 0 && <Note>{all.length === 0 ? "Nothing has happened in this project yet." : "Nothing changed in this time."}</Note>}
        {byDay.map((day) => (
          <section key={day[0]!.key}>
            <h2 className="mb-2 text-sm text-[var(--text-muted)]">{dayName(day[0]!.at)}</h2>
            <Rows>
              {day.map((e) => (
                <li key={e.key}>
                  <button
                    type="button"
                    aria-pressed={selected?.id === e.memory.id}
                    onClick={() => setSelected(e.memory)}
                    className={cn("flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-[var(--bg-tertiary)]", selected?.id === e.memory.id && "bg-[var(--bg-tertiary)]")}
                  >
                    <KindDot kind={e.memory.category} />
                    <span className="min-w-0 flex-1 truncate" title={e.memory.content}>{e.memory.content}</span>
                    <span className="shrink-0 text-[var(--text-muted)]" title={e.at.toLocaleString()}>{e.what}</span>
                  </button>
                </li>
              ))}
            </Rows>
          </section>
        ))}
        {inRange.length > limit && (
          <button type="button" onClick={() => setLimit(limit + PAGE_SIZE)} className="text-sm text-[var(--accent)] hover:underline">
            Show older changes
          </button>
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

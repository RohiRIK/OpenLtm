"use client";

import { useEffect, useMemo, useState } from "react";
import { Panel, Section } from "@/components/Page";
import { api } from "@/lib/api";
import { count } from "@/lib/words";

const WEEKS = 53;
const DAY_MS = 86_400_000;

interface Day { date: string; saved: number }

/** Weeks as columns, Sunday first, ending today. Days are UTC, like the dates in the database. */
function buildWeeks(perDay: Map<string, number>): Day[][] {
  const today = new Date();
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const start = end - ((WEEKS - 1) * 7 + today.getUTCDay()) * DAY_MS;
  return Array.from({ length: WEEKS }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => start + (week * 7 + day) * DAY_MS)
      .filter((time) => time <= end)
      .map((time) => {
        const date = new Date(time).toISOString().slice(0, 10);
        return { date, saved: perDay.get(date) ?? 0 };
      }),
  );
}

function shade(saved: number, max: number): string {
  if (saved === 0) return "var(--bg-tertiary)";
  return `color-mix(in srgb, var(--accent) ${saved / max <= 1 / 3 ? 40 : saved / max <= 2 / 3 ? 70 : 100}%, var(--bg-tertiary))`;
}

function monthName(date: string): string {
  return new Date(date).toLocaleString("en", { month: "short", timeZone: "UTC" });
}

/** How many memories were saved on each day of the past year. */
export default function ActivityHeatmap() {
  const [perDay, setPerDay] = useState<Map<string, number> | null>(null);

  useEffect(() => {
    let alive = true;
    api.graph().then(({ nodes }) => {
      if (!alive) return;
      const days = new Map<string, number>();
      for (const node of nodes) {
        if (!node.created_at || "is_project" in node || "is_context" in node) continue;
        const day = node.created_at.slice(0, 10);
        days.set(day, (days.get(day) ?? 0) + 1);
      }
      setPerDay(days);
    }).catch(() => { /* The page already reports a server that does not answer. */ });
    return () => { alive = false; };
  }, []);

  const weeks = useMemo(() => (perDay ? buildWeeks(perDay) : []), [perDay]);
  if (!perDay) return null;

  const days = weeks.flat();
  const max = Math.max(...days.map((d) => d.saved));
  const total = days.reduce((sum, d) => sum + d.saved, 0);

  return (
    <Section title="Activity" note={`${count(total, "memory", "memories")} saved in the past year.`}>
      <Panel className="overflow-x-auto p-4">
        <div className="flex min-w-[640px] gap-[3px]" role="img" aria-label={`${count(total, "memory", "memories")} saved in the past year`}>
          {weeks.map((week, i) => {
            const month = monthName(week[0]!.date);
            const isNew = i === 0 || monthName(weeks[i - 1]![0]!.date) !== month;
            // The first column often holds the tail of a month, whose name would touch the next one.
            const label = isNew && !(i === 0 && monthName(weeks[2]![0]!.date) !== month) ? month : "";
            return (
              <div key={week[0]!.date} className="min-w-0 flex-1 space-y-[3px]">
                <div className="h-5 whitespace-nowrap text-xs text-[var(--text-muted)]">
                  <span className="block w-0">{label}</span>
                </div>
                {week.map((d) => (
                  <div
                    key={d.date}
                    title={`${d.date}: ${count(d.saved, "memory", "memories")}`}
                    className="aspect-square rounded-[3px]"
                    style={{ backgroundColor: shade(d.saved, max) }}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </Panel>
    </Section>
  );
}

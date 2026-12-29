"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import FadingMemories from "@/components/FadingMemories";
import { Note, Page, Rows, Section } from "@/components/Page";
import { api } from "@/lib/api";
import { STATUS } from "@/lib/healthStatus";
import type { HealthAtRisk, ProjectHealthScore } from "@/lib/types";
import { count } from "@/lib/words";

/** The kinds of notes the score counts: goals, decisions, gotchas and progress. */
const NOTE_KINDS = 4;

function measures({ metrics, contextItemCount }: ProjectHealthScore): { label: string; note: string; value: string; share: number }[] {
  const percent = (share: number): string => `${Math.round(share * 100)}%`;
  return [
    { label: "Memories in use", note: "Memories an agent used in the past 30 days.", value: percent(metrics.memoryFreshness), share: metrics.memoryFreshness },
    { label: "Confidence", note: "How sure your agents are of these memories, on average.", value: percent(metrics.avgConfidence), share: metrics.avgConfidence },
    { label: "Notes on where things stand", note: "Goals, decisions, gotchas and progress. Each kind counts once.", value: `${contextItemCount} of ${NOTE_KINDS} kinds`, share: metrics.contextCoverage },
    { label: "Recent work", note: "Whether an agent used this project in the past two weeks.", value: metrics.sessionActivity > 0 ? "Yes" : "No", share: metrics.sessionActivity },
  ];
}

export default function ProjectHealthPage() {
  const { name } = useParams<{ name: string }>();
  const projectName = decodeURIComponent(name);
  const [data, setData] = useState<{ score: ProjectHealthScore | null; fading: HealthAtRisk[] } | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const [scores, health] = await Promise.all([api.projectHealth(), api.health()]);
      setData({
        score: scores.find((s) => s.project === projectName) ?? null,
        fading: health.atRisk.filter((m) => m.project_scope === projectName),
      });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [projectName]);
  useEffect(() => { void load(); }, [load]);

  const score = data?.score;
  return (
    <Page title="Health" summary="How current this project's memories are.">
      {failed && <Note alert>The memory server did not answer. Reload the page to try again.</Note>}
      {!failed && !data && <Note>Loading…</Note>}
      {data && !score && <Note>No memories in this project yet, so there is nothing to measure.</Note>}
      {score && (
        <>
          <div className="flex items-center gap-5 rounded-lg bg-[var(--bg-secondary)] p-5">
            <p className="shrink-0 whitespace-nowrap text-4xl font-semibold tabular-nums">{score.score}<span className="text-base font-normal text-[var(--text-muted)]"> of 100</span></p>
            <div>
              <p className="flex items-center gap-2 font-medium">
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS[score.status].color }} />
                {STATUS[score.status].label}
              </p>
              <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                {score.staleCount > 0 ? `${count(score.staleCount, "memory", "memories")} not used for a month.` : "No memory has gone unused for a month."}
              </p>
            </div>
          </div>
          <Section title="What the score is made of">
            <Rows>
              {measures(score).map((m) => (
                <li key={m.label} className="px-5 py-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="font-medium">{m.label}</span>
                    <span className="shrink-0 text-sm tabular-nums">{m.value}</span>
                  </div>
                  <p className="mt-0.5 text-sm text-[var(--text-muted)]">{m.note}</p>
                  <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--bg-tertiary)]">
                    <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.min(1, m.share) * 100}%` }} />
                  </div>
                </li>
              ))}
            </Rows>
          </Section>
          <FadingMemories memories={data.fading} onChange={() => void load()} />
          <p className="text-sm text-[var(--text-muted)]">
            <Link href="/settings/health" className="text-[var(--accent)] hover:underline">Cleanup</Link> retires unused memories in every project.
          </p>
        </>
      )}
    </Page>
  );
}

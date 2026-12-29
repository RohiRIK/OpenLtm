"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import ActivityHeatmap from "@/components/ActivityHeatmap";
import FadingMemories from "@/components/FadingMemories";
import { Note, Page, Rows, Section } from "@/components/Page";
import { api } from "@/lib/api";
import { STATUS } from "@/lib/healthStatus";
import { ago } from "@/lib/time";
import type { HealthData, ProjectHealthScore } from "@/lib/types";
import { count, shortName } from "@/lib/words";

export default function ProjectsHome() {
  const [projects, setProjects] = useState<ProjectHealthScore[] | null>(null);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, h] = await Promise.all([api.projectHealth(), api.health()]);
      setProjects(p);
      setHealth(h);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <Page title="Projects" summary="What your agents remember, project by project.">
      {failed && <Note alert>The memory server did not answer. Reload the page to try again.</Note>}
      {!failed && (!projects || !health) && <Note>Loading…</Note>}
      {projects && health && (
        <>
          <Section title="All projects" aside={`${projects.length} total`}>
            {projects.length === 0 ? (
              <Note>No projects yet. A project appears here when an agent saves its first memory in it.</Note>
            ) : (
              <Rows>{projects.map((p) => <ProjectRow key={p.project} project={p} />)}</Rows>
            )}
          </Section>
          <FadingMemories memories={health.atRisk} onChange={() => void load()} />
          <ActivityHeatmap />
        </>
      )}
    </Page>
  );
}

function ProjectRow({ project: p }: { project: ProjectHealthScore }) {
  const status = STATUS[p.status];
  const facts = [
    count(p.memoryCount, "memory", "memories"),
    p.lastActivityAt ? `last used ${ago(p.lastActivityAt)}` : "not used yet",
    ...(p.staleCount > 0 ? [`${p.staleCount} unused for a month`] : []),
  ];
  return (
    <li>
      <Link
        href={`/projects/${encodeURIComponent(p.project)}`}
        title={p.project}
        className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-[var(--bg-tertiary)]"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{shortName(p.project)}</span>
          <span className="block text-sm text-[var(--text-muted)]">{facts.join(" · ")}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-sm" title={`Health score: ${p.score} of 100`}>
          <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: status.color }} />
          {status.label}
        </span>
        <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
      </Link>
    </li>
  );
}

"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { KindDot, Note, Page, PanelSlot, Rows, Section } from "@/components/Page";
import ProjectRelevance from "@/components/ProjectRelevance";
import Sidebar from "@/components/Sidebar";
import type { MemoryNode, ProjectDetail } from "@/lib/types";
import { useEscape } from "@/lib/useEscape";
import { useProject } from "@/lib/useProject";
import { count, shortName } from "@/lib/words";

const CONTEXT = [
  { type: "goal", title: "Goals" },
  { type: "decision", title: "Decisions" },
  { type: "gotcha", title: "Gotchas" },
  { type: "progress", title: "Progress" },
] as const;

export default function ProjectOverviewPage() {
  const { name } = useParams<{ name: string }>();
  const projectName = decodeURIComponent(name);
  const { detail, failed, reload } = useProject(projectName);
  const [selected, setSelected] = useState<MemoryNode | null>(null);
  useEscape(() => setSelected(null));

  return (
    <div className="relative flex h-full overflow-hidden">
      <Page
        title={shortName(projectName)}
        summary={detail && [
          count(detail.memories.length, "memory", "memories"),
          count(detail.relations.length, "connection"),
        ].join(" · ")}
      >
        {failed && <Note alert>Could not load this project. Reload the page to try again.</Note>}
        {!failed && !detail && <Note>Loading…</Note>}
        {detail && (
          <>
            <Context detail={detail} />
            <ProjectRelevance detail={detail} selectedId={selected?.id ?? null} onSelect={setSelected} onRated={reload} />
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

/** What agents read first when they start work here. */
function Context({ detail }: { detail: ProjectDetail }) {
  const groups = CONTEXT.filter(({ type }) => detail.context[type]?.length);
  if (groups.length === 0) return null;
  return (
    <Section title="Where things stand" note="Goals, decisions and progress your agents noted while working.">
      <div className="space-y-5">
        {groups.map(({ type, title }) => (
          <div key={type}>
            <h3 className="mb-2 flex items-center gap-2 text-sm text-[var(--text-muted)]">
              <KindDot kind={type} />
              {title}
            </h3>
            <Rows>
              {detail.context[type]!.map((item, i) => (
                <li key={`${item.created_at}-${i}`} className="px-4 py-3 text-sm leading-relaxed [overflow-wrap:anywhere]">{item.content}</li>
              ))}
            </Rows>
          </div>
        ))}
      </div>
    </Section>
  );
}

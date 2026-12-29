"use client";

import dynamic from "next/dynamic";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import type { GraphHandle } from "@/components/Graph";
import { Chip, Note } from "@/components/Page";
import Sidebar from "@/components/Sidebar";
import { linkEnd } from "@/lib/mapLayout";
import { openOnMap } from "@/lib/openOnMap";
import { relationWords } from "@/lib/relationWords";
import type { GraphData, GraphNode } from "@/lib/types";
import { useEscape } from "@/lib/useEscape";
import { useProject } from "@/lib/useProject";
import { count } from "@/lib/words";

// The canvas uses browser APIs, so it can't render on the server.
const Graph = dynamic(() => import("@/components/Graph"), { ssr: false });

const PANEL_WIDTH = 360;

/** One project's part of the map, with a filter for how memories are linked. */
export default function ProjectConnectionsPage() {
  const { name } = useParams<{ name: string }>();
  const projectName = decodeURIComponent(name);
  const router = useRouter();
  const { detail, failed, reload } = useProject(projectName);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [relation, setRelation] = useState<string | null>(null);
  const graphRef = useRef<GraphHandle>(null);
  useEscape(() => setSelected(null));

  const data = useMemo((): GraphData => {
    const nodes = detail?.memories ?? [];
    const ids = new Set(nodes.map((n) => n.id));
    return { nodes, links: (detail?.relations ?? []).filter((l) => ids.has(linkEnd(l.source)) && ids.has(linkEnd(l.target))) };
  }, [detail]);

  const relations = useMemo(() => {
    const totals = new Map<string, number>();
    for (const l of data.links) totals.set(l.type, (totals.get(l.type) ?? 0) + 1);
    return [...totals].sort((a, b) => b[1] - a[1]);
  }, [data]);

  const matchIds = useMemo(
    () => (relation ? new Set(data.links.filter((l) => l.type === relation).flatMap((l) => [linkEnd(l.source), linkEnd(l.target)])) : undefined),
    [data, relation],
  );

  function openLinked(id: number): void {
    const node = data.nodes.find((n) => n.id === id);
    // A link can lead to another project, which only the full map shows.
    if (node) setSelected(node);
    else openOnMap(router, id);
  }

  function filter(type: string | null): void {
    setRelation(type);
    setSelected(null);
    graphRef.current?.fitToScreen();
  }

  const elsewhere = (detail?.relations.length ?? 0) - data.links.length;
  return (
    <div className="flex h-full flex-col">
      <header className="space-y-3 px-5 pb-3 pt-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Connections</h1>
          {detail && (
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              {count(data.links.length, "connection")} in this project
              {elsewhere > 0 && <>, {elsewhere} to other projects on the <Link href="/graph" className="text-[var(--accent)] hover:underline">map</Link></>}
            </p>
          )}
        </div>
        {relations.length > 0 && (
          <div role="group" aria-label="Show one kind of connection" className="flex flex-wrap gap-1">
            <Chip pressed={relation === null} onClick={() => filter(null)}>All</Chip>
            {relations.map(([type, total]) => (
              <Chip key={type} pressed={relation === type} onClick={() => filter(relation === type ? null : type)}>
                {relationWords(type, "outgoing")} <span className="tabular-nums text-[var(--text-muted)]">{total}</span>
              </Chip>
            ))}
          </div>
        )}
      </header>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {failed && <div className="px-5"><Note alert>Could not load this project. Reload the page to try again.</Note></div>}
        {!failed && !detail && <div className="px-5"><Note>Loading…</Note></div>}
        {detail && data.links.length === 0 && <div className="px-5"><Note>No memories in this project are linked to each other yet.</Note></div>}
        {data.links.length > 0 && (
          <Graph
            ref={graphRef}
            data={data}
            selectedId={selected?.id ?? null}
            matchIds={matchIds}
            relation={relation}
            coveredRight={selected ? PANEL_WIDTH : 0}
            onNodeClick={setSelected}
            onBackgroundClick={() => setSelected(null)}
          />
        )}
        {selected && (
          <div className="enter-panel absolute inset-y-0 right-0 z-20 max-w-full" style={{ width: PANEL_WIDTH }}>
            <Sidebar node={selected} onClose={() => setSelected(null)} onRelationClick={openLinked} onUpdated={reload} />
          </div>
        )}
      </div>
    </div>
  );
}

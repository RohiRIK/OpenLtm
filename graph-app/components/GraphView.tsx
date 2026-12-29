"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import ClusterControls from "@/components/ClusterControls";
import { Chip } from "@/components/Page";
import Sidebar from "@/components/Sidebar";
import FilterRail from "@/components/graph/FilterRail";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { linkEnd } from "@/lib/mapLayout";
import { nodeColor } from "@/lib/nodeColors";
import { useOpenOnMap } from "@/lib/openOnMap";
import { capitalize } from "@/lib/relationWords";
import { useWebSocket } from "@/lib/useWebSocket";
import { cn } from "@/lib/utils";
import type { Cluster, GraphData, GraphNode, Tag } from "@/lib/types";
import type { GraphHandle } from "@/components/Graph";

// The canvas uses browser APIs, so it can't render on the server.
const Graph = dynamic(() => import("@/components/Graph"), { ssr: false, loading: () => <Message>Loading map…</Message> });

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:7331";
const HIDDEN_KEY = "ltm_hidden_projects";
const CLUSTERS_KEY = "showClusters";
const PANEL_WIDTH = 360;
const KIND_ORDER = ["architecture", "constraint", "gotcha", "pattern", "workflow", "preference", "goal", "decision", "progress"];

function readHidden(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try { return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]") as string[]); }
  catch { return new Set(); }
}

/** Only what the map draws, so a vote or a recall doesn't redraw it. */
function fingerprint(g: GraphData): string {
  return JSON.stringify([
    g.nodes.map((n) => [n.id, n.label, n.content, n.category, n.importance, n.project_scope, n.tags]),
    g.links.map((l) => [linkEnd(l.source), linkEnd(l.target), l.type]),
  ]);
}

export default function GraphView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const graphRef = useRef<GraphHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const fingerprintRef = useRef("");

  const [data, setData] = useState<GraphData | null>(null);
  const [failed, setFailed] = useState(false);
  const [tags, setTags] = useState<Tag[]>([]);
  const [clusters, setClusters] = useState<Cluster[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(() => Number(searchParams.get("memory")) || null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const [activeTags, setActiveTags] = useState<Set<string>>(new Set());
  const [activeProject, setActiveProject] = useState<string | null>(() => searchParams.get("project"));
  const [importanceMin, setImportanceMin] = useState(() => Math.max(1, Math.min(5, Number(searchParams.get("importance")) || 1)));
  const [hiddenProjects, setHiddenProjects] = useState<Set<string>>(readHidden);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showClusters, setShowClusters] = useState(
    () => typeof window !== "undefined" && localStorage.getItem(CLUSTERS_KEY) === "true",
  );

  // ── Data ───────────────────────────────────────────────────────────────────

  const load = useCallback(async () => {
    try {
      const g = await api.graph();
      const next = fingerprint(g);
      setFailed(false);
      if (next === fingerprintRef.current) return;
      fingerprintRef.current = next;
      setData(g);
    } catch {
      setFailed(true);
    }
  }, []);
  const loadClusters = useCallback(async () => {
    // Groups may not be computed yet; the map works without them.
    setClusters(await api.clusters().catch(() => []));
  }, []);

  useEffect(() => { void load(); void loadClusters(); }, [load, loadClusters]);
  useEffect(() => { api.tags().then(setTags).catch(() => {}); }, []);
  useWebSocket(WS_URL, load, loadClusters);

  useEffect(() => {
    const params = new URLSearchParams();
    if (activeProject) params.set("project", activeProject);
    if (importanceMin > 1) params.set("importance", String(importanceMin));
    if (selectedId !== null) params.set("memory", String(selectedId));
    const search = params.size ? `?${params}` : "";
    if (search !== window.location.search) router.replace(`${window.location.pathname}${search}`, { scroll: false });
  }, [activeProject, importanceMin, selectedId, router]);

  // ── What is on the map, and what stands out ────────────────────────────────

  const nodeById = useMemo(() => new Map(data?.nodes.map((n) => [n.id, n])), [data]);
  const selected = selectedId === null ? null : nodeById.get(selectedId) ?? null;

  const shown = useMemo((): GraphData | null => {
    if (!data) return null;
    const nodes = data.nodes.filter((n) => {
      const project = "is_project" in n ? n.label : n.project_scope;
      if (project && hiddenProjects.has(project)) return false;
      if (activeProject && project !== activeProject) return false;
      return "is_project" in n || "is_context" in n || n.importance >= importanceMin;
    });
    const ids = new Set(nodes.map((n) => n.id));
    return { nodes, links: data.links.filter((l) => ids.has(linkEnd(l.source)) && ids.has(linkEnd(l.target))) };
  }, [data, activeProject, importanceMin, hiddenProjects]);

  const items = useMemo(() => shown?.nodes.filter((n) => !("is_project" in n)) ?? [], [shown]);
  const kinds = useMemo(() => {
    const place = (k: string): number => (KIND_ORDER.includes(k) ? KIND_ORDER.indexOf(k) : KIND_ORDER.length);
    return [...new Set(items.map((n) => n.category))].sort((a, b) => place(a) - place(b));
  }, [items]);

  const search = query.trim().toLowerCase();
  const matches = useMemo((): GraphNode[] | undefined => {
    if (!search && !kind && !activeTags.size) return undefined;
    return items.filter((n) =>
      (!kind || n.category === kind) &&
      (!activeTags.size || n.tags.some((t) => activeTags.has(t))) &&
      (!search || n.label.toLowerCase().includes(search) || n.content.toLowerCase().includes(search)));
  }, [items, kind, activeTags, search]);
  const matchIds = useMemo(() => matches && new Set(matches.map((n) => n.id)), [matches]);

  // ── Actions ────────────────────────────────────────────────────────────────

  const saveHidden = useCallback((next: Set<string>) => {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...next]));
    setHiddenProjects(next);
  }, []);

  function openMemory(id: number): void {
    const node = nodeById.get(id);
    if (!node) return;
    if (!shown?.nodes.some((n) => n.id === id)) {
      // A linked memory can sit behind a filter; clear what hides it.
      setActiveProject(null);
      setImportanceMin(1);
      if (node.project_scope && hiddenProjects.has(node.project_scope)) {
        saveHidden(new Set([...hiddenProjects].filter((p) => p !== node.project_scope)));
      }
    }
    setSelectedId(id);
  }
  useOpenOnMap(openMemory);

  function showAll(): void {
    setSelectedId(null);
    setQuery("");
    setKind(null);
    setActiveTags(new Set());
    setActiveProject(null);
    setImportanceMin(1);
    graphRef.current?.fitToScreen();
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (document.querySelector("[role=dialog]")) return;
      const typing = (e.target as HTMLElement).closest("input, textarea, select");
      if (e.key === "Escape" && !(typing && typing !== searchRef.current)) {
        setSelectedId(null);
        setFiltersOpen(false);
      } else if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const hiddenFilters = activeTags.size + (activeProject ? 1 : 0) + (importanceMin > 1 ? 1 : 0) + hiddenProjects.size;

  return (
    <div className="flex h-full flex-col">
      <header className="space-y-3 px-5 pb-3 pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-2xl font-semibold tracking-tight">Map</h1>
          <label className="flex h-9 w-56 items-center gap-2 rounded-lg bg-[var(--bg-secondary)] px-3 focus-within:ring-2 focus-within:ring-[var(--accent)]">
            <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setSelectedId(null); }}
              onKeyDown={(e) => { if (e.key === "Enter" && matches?.[0]) openMemory(matches[0].id); }}
              placeholder="Find a memory"
              aria-label="Find a memory"
              className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
            />
          </label>
          <Button variant="secondary" size="sm" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)}>
            <SlidersHorizontal className="mr-2 h-4 w-4" aria-hidden />
            Filters
            {hiddenFilters > 0 && <span aria-hidden className="ml-2 tabular-nums text-[var(--accent)]">{hiddenFilters}</span>}
          </Button>
          <Button variant="secondary" size="sm" onClick={showAll}>Show all</Button>
        </div>
        <div role="group" aria-label="Show one kind of memory" className="flex flex-wrap gap-1">
          <Chip pressed={kind === null} onClick={() => { setKind(null); setSelectedId(null); }}>All</Chip>
          {kinds.map((k) => (
            <Chip key={k} pressed={kind === k} kind={k} onClick={() => { setKind(kind === k ? null : k); setSelectedId(null); }}>
              {capitalize(k)}
            </Chip>
          ))}
        </div>
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {!shown ? (
          <Message>
            {failed ? <>The memory server did not answer. <Button variant="link" onClick={() => void load()}>Try again</Button></> : "Loading map…"}
          </Message>
        ) : items.length === 0 ? (
          <Message>
            {data!.nodes.length === 0 ? "No memories yet. They appear here as your agents learn." : (
              <>The filters hide every memory. <Button variant="link" onClick={() => { saveHidden(new Set()); showAll(); }}>Clear filters</Button></>
            )}
          </Message>
        ) : (
          <Graph
            ref={graphRef}
            data={shown}
            selectedId={selected?.id ?? null}
            matchIds={matchIds}
            clusters={showClusters ? clusters : undefined}
            coveredRight={selected ? PANEL_WIDTH : 0}
            onNodeClick={(n) => setSelectedId(n.id)}
            onProjectClick={(name) => router.push(`/projects/${encodeURIComponent(name)}`)}
            onBackgroundClick={() => { setSelectedId(null); setFiltersOpen(false); }}
          />
        )}

        {matches?.length === 0 && items.length > 0 && !selected && (
          <p role="status" className="pointer-events-none absolute inset-x-0 top-4 text-center text-sm text-[var(--text-muted)]">
            No memory matches.
          </p>
        )}

        {filtersOpen && (
          <section aria-label="Filters" className="enter-panel absolute right-4 top-0 z-30 max-h-[calc(100%-1rem)] w-80 max-w-[calc(100%-2rem)] overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Filters</h2>
              <button aria-label="Close filters" onClick={() => setFiltersOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <FilterRail
              nodes={data?.nodes ?? []}
              importanceMin={importanceMin}
              onImportanceMin={setImportanceMin}
              activeProject={activeProject}
              hiddenProjects={hiddenProjects}
              onSelectProject={setActiveProject}
              onToggleHide={(name) => saveHidden(toggled(hiddenProjects, name))}
              tags={tags}
              activeTags={activeTags}
              onToggleTag={(name) => setActiveTags((prev) => toggled(prev, name))}
              onClearTags={() => setActiveTags(new Set())}
            />
            <div className="mt-4 border-t border-[var(--border)] pt-4">
              <ClusterControls
                showClusters={showClusters}
                onToggle={(on) => { setShowClusters(on); localStorage.setItem(CLUSTERS_KEY, String(on)); }}
                onRecomputed={() => void loadClusters()}
              />
            </div>
          </section>
        )}

        {selected && (
          <div className="enter-panel absolute inset-y-0 right-0 z-20 max-w-full" style={{ width: PANEL_WIDTH }}>
            <Sidebar node={selected} onClose={() => setSelectedId(null)} onRelationClick={openMemory} onUpdated={() => void load()} />
          </div>
        )}
      </div>
    </div>
  );
}

function toggled(set: Set<string>, name: string): Set<string> {
  return set.has(name) ? new Set([...set].filter((x) => x !== name)) : new Set([...set, name]);
}

function Message({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">{children}</div>;
}

"use client";
import { Component, forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import ForceGraph2D from "react-force-graph-2d";
import type { ForceGraphMethods, NodeObject } from "react-force-graph-2d";
import { useTheme } from "next-themes";

import { hullPoints } from "@/lib/convexHull";
import { layoutMap, linkEnd, type MapGroup, type MapLink, type MapNode } from "@/lib/mapLayout";
import { nodeColor } from "@/lib/nodeColors";
import type { Cluster, GraphData, GraphNode } from "@/lib/types";

// ─── Public types ─────────────────────────────────────────────────────────────

export interface GraphHandle {
  zoomToNode: (id: number) => void;
  fitToScreen: () => void;
}

interface Props {
  data: GraphData;
  selectedId?: number | null;
  /** When set, every memory outside it fades. */
  matchIds?: Set<number>;
  /** When set, only links of this type are drawn. */
  relation?: string | null;
  /** Draws a soft outline around memories the server grouped by similarity. */
  clusters?: Cluster[];
  /** Pixels on the right that a panel covers, so a memory is centered in what stays visible. */
  coveredRight?: number;
  onNodeClick: (node: GraphNode) => void;
  onBackgroundClick?: () => void;
  /** A click on a project's name. */
  onProjectClick?: (name: string) => void;
}

// ─── Drawing constants (screen pixels unless noted) ───────────────────────────

const LABEL_SIZE = 12;
const LABEL_LINE = 15;
const LABEL_CHARS = 20;
const LABEL_LINES = 3;
const MAX_LABELS = 90;
const FIT_MARGIN = 28;
const MIN_FIT_ZOOM = 0.02;
// High enough that one small project still fills the screen.
const MAX_FIT_ZOOM = 2.4;
const MAX_FOCUS_ZOOM = 2.6;
const FADED = 0.13;
/** Share of the remaining distance covered per frame when a memory fades in or out. */
const FADE_STEP = 0.18;
const GLIDE_MS = 600;
const NO_CLUSTERS: Cluster[] = [];

interface MapColors {
  bg: string;
  region: string;
  text: string;
  muted: string;
  accent: string;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Canvas can't read CSS variables, so resolve them through an element. */
function readColors(el: HTMLElement): MapColors {
  const probe = document.createElement("span");
  el.appendChild(probe);
  const read = (name: string): string => {
    probe.style.color = `var(${name})`;
    return getComputedStyle(probe).color;
  };
  const colors = {
    bg: read("--bg-primary"),
    region: read("--bg-secondary"),
    text: read("--text-primary"),
    muted: read("--text-muted"),
    accent: read("--accent"),
  };
  probe.remove();
  return colors;
}

function wrapLabel(text: string): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= LABEL_CHARS) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word.length > LABEL_CHARS ? `${word.slice(0, LABEL_CHARS - 1)}…` : word;
  }
  if (current) lines.push(current);
  if (lines.length <= LABEL_LINES) return lines;
  const last = lines[LABEL_LINES - 1]!;
  return [...lines.slice(0, LABEL_LINES - 1), last.endsWith("…") ? last : `${last}…`];
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function glideMs(): number {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : GLIDE_MS;
}

// ─── Error boundary ───────────────────────────────────────────────────────────

class GraphErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-2 text-sm text-red-400">
          <span>The map could not be drawn.</span>
          <button className="underline" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ─── Map ──────────────────────────────────────────────────────────────────────

const Graph = forwardRef<GraphHandle, Props>(function Graph(
  { data, selectedId = null, matchIds, relation = null, clusters = NO_CLUSTERS, coveredRight = 0, onNodeClick, onBackgroundClick, onProjectClick },
  ref
) {
  const { resolvedTheme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fgRef = useRef<ForceGraphMethods | undefined>(undefined);
  const colorsRef = useRef<MapColors | null>(null);
  const alphaRef = useRef(new Map<number, number>());
  const labelLinesRef = useRef(new Map<string, string[]>());
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  // The canvas only redraws while something moves, so an idle map costs nothing.
  const [moving, setMoving] = useState(true);

  const layout = useMemo(() => layoutMap(data, clusters), [data, clusters]);
  const nodeById = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  const neighbors = useMemo(() => {
    const map = new Map<number, Set<number>>(layout.nodes.map((n) => [n.id, new Set([n.id])]));
    for (const l of layout.links) {
      const a = linkEnd(l.source);
      const b = linkEnd(l.target);
      map.get(a)?.add(b);
      map.get(b)?.add(a);
    }
    return map;
  }, [layout]);

  const focusId = selectedId !== null && nodeById.has(selectedId) ? selectedId : hoveredId;
  const focus = focusId === null ? undefined : neighbors.get(focusId);

  // ── Size and theme ─────────────────────────────────────────────────────────

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      if (width > 0 && height > 0) setSize({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // next-themes swaps the class on <html> in its own effect, so read after it.
    const frame = requestAnimationFrame(() => {
      if (containerRef.current) colorsRef.current = readColors(containerRef.current);
      setMoving(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [resolvedTheme]);

  useEffect(() => {
    setMoving(true);
    const timer = setTimeout(() => setMoving(false), 900);
    return () => clearTimeout(timer);
  }, [focusId, matchIds, layout, size, resolvedTheme]);

  // ── Camera ─────────────────────────────────────────────────────────────────

  const show = useCallback((box: Box, maxZoom: number, ms: number): void => {
    const fg = fgRef.current;
    if (!fg || !size) return;
    const covered = size.width - coveredRight > 240 ? coveredRight : 0;
    const width = size.width - covered - FIT_MARGIN * 2;
    const height = size.height - FIT_MARGIN * 2;
    const zoom = Math.max(MIN_FIT_ZOOM, Math.min(maxZoom, width / (box.right - box.left), height / (box.bottom - box.top)));
    fg.zoom(zoom, ms);
    fg.centerAt((box.left + box.right) / 2 + covered / 2 / zoom, (box.top + box.bottom) / 2, ms);
  }, [size, coveredRight]);

  const fit = useCallback((ms: number): void => {
    if (!layout.groups.length) return;
    show({
      left: Math.min(...layout.groups.map((g) => g.x - g.r)),
      right: Math.max(...layout.groups.map((g) => g.x + g.r)),
      // Room for the project names, which sit above the circles.
      top: Math.min(...layout.groups.map((g) => g.y - g.r)) - 24,
      bottom: Math.max(...layout.groups.map((g) => g.y + g.r)),
    }, MAX_FIT_ZOOM, ms);
  }, [layout, show]);

  const glideTo = useCallback((id: number): void => {
    const near = [...(neighbors.get(id) ?? [])].flatMap((n) => nodeById.get(n) ?? []);
    const node = nodeById.get(id);
    if (!node) return;
    // Keep the memory in the middle, with everything it links to in view.
    const reach = Math.max(70, ...near.map((n) => Math.max(Math.abs(n.x - node.x), Math.abs(n.y - node.y)) + 40));
    show({ left: node.x - reach, right: node.x + reach, top: node.y - reach, bottom: node.y + reach }, MAX_FOCUS_ZOOM, glideMs());
  }, [neighbors, nodeById, show]);

  useImperativeHandle(ref, () => ({ zoomToNode: glideTo, fitToScreen: () => fit(glideMs()) }), [glideTo, fit]);

  // Glide when the selection changes, and frame the whole map when the data or the window does.
  const glideRef = useRef(glideTo);
  const fitRef = useRef(fit);
  const openIdRef = useRef(selectedId);
  useEffect(() => {
    glideRef.current = glideTo;
    fitRef.current = fit;
    openIdRef.current = selectedId;
  }, [glideTo, fit, selectedId]);
  useEffect(() => { if (selectedId !== null) glideRef.current(selectedId); }, [selectedId]);
  useEffect(() => {
    if (!size) return;
    // The canvas mounts in this same commit; wait for its first frame.
    // A memory that stays open keeps its place when the data refreshes.
    const frame = requestAnimationFrame(() => {
      fitRef.current(0);
      if (openIdRef.current !== null) glideRef.current(openIdRef.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [layout, size]);

  // ── Drawing ────────────────────────────────────────────────────────────────

  const targetAlpha = (id: number): number => {
    if (focus && (selectedId !== null || !matchIds)) return focus.has(id) ? 1 : selectedId !== null ? FADED : 0.35;
    return matchIds && !matchIds.has(id) ? FADED : 1;
  };

  const drawRegions = (ctx: CanvasRenderingContext2D, scale: number): void => {
    const colors = colorsRef.current;
    if (!colors) return;
    for (const n of layout.nodes) {
      const target = targetAlpha(n.id);
      const now = alphaRef.current.get(n.id) ?? 0;
      alphaRef.current.set(n.id, Math.abs(target - now) < 0.01 ? target : now + (target - now) * FADE_STEP);
    }
    ctx.save();
    ctx.fillStyle = colors.region;
    for (const g of layout.groups) {
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, 2 * Math.PI);
      ctx.fill();
    }
    for (const cluster of clusters) drawCluster(ctx, cluster, nodeById, scale);
    ctx.restore();
  };

  const drawLink = useCallback((obj: object, ctx: CanvasRenderingContext2D, scale: number): void => {
    const colors = colorsRef.current;
    const link = obj as MapLink;
    if (!colors || typeof link.source === "number" || typeof link.target === "number") return;
    if (relation && link.type !== relation) return;
    const { source: a, target: b } = link;
    const inFocus = focusId !== null && (a.id === focusId || b.id === focusId);
    const alpha = Math.min(alphaRef.current.get(a.id) ?? 0, alphaRef.current.get(b.id) ?? 0);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo((a.x + b.x) / 2 - (b.y - a.y) * 0.16, (a.y + b.y) / 2 + (b.x - a.x) * 0.16, b.x, b.y);
    ctx.strokeStyle = inFocus ? colors.accent : colors.muted;
    ctx.lineWidth = (inFocus ? 2 : 1.2) / scale;
    ctx.globalAlpha = inFocus ? alpha : alpha * (focusId !== null ? 0.18 : 0.5);
    ctx.stroke();
    ctx.restore();
  }, [focusId, relation]);

  const drawNode = useCallback((obj: NodeObject, ctx: CanvasRenderingContext2D, scale: number): void => {
    const node = obj as MapNode;
    const active = node.id === focusId || node.id === hoveredId;
    ctx.save();
    ctx.globalAlpha = alphaRef.current.get(node.id) ?? 0;
    ctx.beginPath();
    // Never smaller than a visible speck, even with hundreds of projects on screen.
    ctx.arc(node.x, node.y, Math.max(node.r, 1.5 / scale) * (active ? 1.25 : 1), 0, 2 * Math.PI);
    ctx.fillStyle = nodeColor(node.category);
    ctx.fill();
    if (node.id === selectedId && colorsRef.current) {
      ctx.strokeStyle = colorsRef.current.text;
      ctx.lineWidth = 2 / scale;
      ctx.stroke();
    }
    ctx.restore();
  }, [focusId, hoveredId, selectedId]);

  const drawLabels = (ctx: CanvasRenderingContext2D, scale: number): void => {
    const colors = colorsRef.current;
    const fg = fgRef.current;
    if (!colors || !fg || !size) return;
    const font = getComputedStyle(containerRef.current!).fontFamily;
    const from = fg.screen2GraphCoords(0, 0);
    const to = fg.screen2GraphCoords(size.width, size.height);
    const taken: Box[] = [];

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.lineJoin = "round";

    ctx.font = `600 ${13 / scale}px ${font}`;
    ctx.globalAlpha = selectedId !== null ? 0.6 : 1;
    for (const g of layout.groups) {
      const width = ctx.measureText(g.label).width;
      const box = { left: g.x - width / 2, right: g.x + width / 2, top: g.y - g.r - 18 / scale, bottom: g.y - g.r - 3 / scale };
      if (taken.some((t) => overlaps(t, box))) continue;
      taken.push(box);
      ctx.fillStyle = colors.muted;
      ctx.fillText(g.label, g.x, box.top);
    }

    const visible = layout.nodes.filter((n) => n.x > from.x && n.x < to.x && n.y > from.y && n.y < to.y);
    const lit = visible.filter((n) => (alphaRef.current.get(n.id) ?? 0) > 0.6);
    const dots = lit.map((n) => ({ id: n.id, left: n.x - n.r, right: n.x + n.r, top: n.y - n.r, bottom: n.y + n.r }));
    const rank = (n: MapNode): number =>
      n.id === hoveredId ? 100 : n.id === focusId ? 90 : focus?.has(n.id) ? 50 + n.importance : n.importance;
    // Importance 5 is named from far away; the rest appear as you zoom in.
    const lowest = scale > 3 ? 1 : scale > 2.2 ? 3 : scale > 1.5 ? 4 : 5;

    ctx.font = `${LABEL_SIZE / scale}px ${font}`;
    ctx.lineWidth = 3.5 / scale;
    ctx.strokeStyle = colors.region;
    ctx.fillStyle = colors.text;
    let drawn = 0;
    for (const n of [...lit].sort((a, b) => rank(b) - rank(a))) {
      const forced = rank(n) >= 90;
      if (drawn >= MAX_LABELS || (!forced && !focus?.has(n.id) && !matchIds?.has(n.id) && n.importance < lowest)) continue;
      let lines = labelLinesRef.current.get(n.label);
      if (!lines) labelLinesRef.current.set(n.label, (lines = wrapLabel(n.label)));
      const half = Math.max(...lines.map((line) => ctx.measureText(line).width)) / 2;
      const height = (lines.length * LABEL_LINE) / scale;
      const gap = n.r * 1.25 + 4 / scale;
      const below = { x: n.x, top: n.y + gap };
      const beside = n.y - height / 2;
      const boxAt = (at: { x: number; top: number }): Box => ({ left: at.x - half, right: at.x + half, top: at.top, bottom: at.top + height });
      const place = [
        below,
        { x: n.x, top: n.y - gap - height },
        { x: n.x + gap + half, top: beside },
        { x: n.x - gap - half, top: beside },
      ].find((at) => {
        const box = boxAt(at);
        return !taken.some((t) => overlaps(t, box)) && !dots.some((d) => d.id !== n.id && overlaps(d, box));
      }) ?? (forced ? below : undefined);
      if (!place) continue;
      taken.push(boxAt(place));
      ctx.globalAlpha = alphaRef.current.get(n.id) ?? 0;
      lines.forEach((line, i) => {
        ctx.strokeText(line, place.x, place.top + (i * LABEL_LINE) / scale);
        ctx.fillText(line, place.x, place.top + (i * LABEL_LINE) / scale);
      });
      drawn++;
    }
    ctx.restore();
  };

  const paintHitArea = useCallback((obj: NodeObject, color: string, ctx: CanvasRenderingContext2D, scale: number): void => {
    const node = obj as MapNode;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(node.x, node.y, Math.max(node.r + 2, 9 / scale), 0, 2 * Math.PI);
    ctx.fill();
  }, []);

  const handleBackgroundClick = (event: MouseEvent): void => {
    const fg = fgRef.current;
    const at = fg?.screen2GraphCoords(event.offsetX, event.offsetY);
    const group = at && layout.groups.find((g) => isInside(g, at, 24 / (fg?.zoom() ?? 1)));
    onBackgroundClick?.();
    if (selectedId !== null || !group) return;
    // A click on the name opens the project; a click inside the circle moves closer.
    if (group.key !== null && onProjectClick && at.y < group.y - group.r) onProjectClick(group.key);
    else show({ left: group.x - group.r, right: group.x + group.r, top: group.y - group.r - 12, bottom: group.y + group.r }, 3, glideMs());
  };

  return (
    <GraphErrorBoundary>
      <div ref={containerRef} className="w-full h-full overflow-hidden" role="img" aria-label="Map of memories, grouped by project">
        {size && (
          <ForceGraph2D
            ref={fgRef}
            width={size.width}
            height={size.height}
            graphData={layout}
            minZoom={MIN_FIT_ZOOM}
            maxZoom={5}
            nodeLabel={() => ""}
            nodeCanvasObject={drawNode}
            nodePointerAreaPaint={paintHitArea}
            linkCanvasObject={drawLink}
            onRenderFramePre={drawRegions}
            onRenderFramePost={drawLabels}
            onNodeClick={(node) => onNodeClick(node as MapNode)}
            onNodeHover={(node) => setHoveredId(node ? (node as MapNode).id : null)}
            onBackgroundClick={handleBackgroundClick}
            enableNodeDrag={false}
            cooldownTicks={0}
            autoPauseRedraw={!moving}
          />
        )}
      </div>
    </GraphErrorBoundary>
  );
});

function isInside(g: MapGroup, at: { x: number; y: number }, nameHeight: number): boolean {
  const inCircle = Math.hypot(at.x - g.x, at.y - g.y) <= g.r;
  const onName = Math.abs(at.x - g.x) < g.r && at.y < g.y - g.r && at.y > g.y - g.r - nameHeight;
  return inCircle || onName;
}

function drawCluster(ctx: CanvasRenderingContext2D, cluster: Cluster, nodeById: Map<number, MapNode>, scale: number): void {
  // A cluster can span projects; outline each project's part so no shape crosses the map.
  const parts = new Map<string | null, [number, number][]>();
  for (const id of cluster.node_ids) {
    const n = nodeById.get(id);
    if (!n) continue;
    const key = n.project_scope ?? null;
    parts.set(key, [...(parts.get(key) ?? []), [n.x, n.y]]);
  }
  for (const points of parts.values()) {
    const hull = points.length > 1 ? hullPoints(points, 16) : null;
    if (!hull) continue;
    ctx.beginPath();
    hull.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.lineJoin = "round";
    ctx.strokeStyle = `${cluster.color}90`;
    ctx.lineWidth = 1.5 / scale;
    ctx.stroke();
  }
}

export default Graph;

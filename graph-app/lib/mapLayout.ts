/**
 * mapLayout.ts: fixed positions for the memory map.
 *
 * Every project is a circle that holds its own memories, so a memory's place
 * says which project it belongs to. Positions are computed once per data set
 * (no live simulation): the map never drifts, and the same data always gives
 * the same picture.
 */
import { forceCollide, forceLink, forceSimulation, forceX, forceY } from "d3-force";
import { buildClusterForce } from "./clusterForce";
import { nodeRadius } from "./nodeColors";
import type { Cluster, GraphData, GraphLink, GraphNode } from "./types";

export type MapNode = GraphNode & {
  x: number;
  y: number;
  fx: number;
  fy: number;
  r: number;
  clusterId?: string;
};

export type MapLink = Omit<GraphLink, "source" | "target"> & {
  source: number | MapNode;
  target: number | MapNode;
};

export interface MapGroup {
  /** Project name, or null for memories that apply to every project. */
  key: string | null;
  label: string;
  x: number;
  y: number;
  r: number;
}

export interface MapLayout {
  nodes: MapNode[];
  links: MapLink[];
  groups: MapGroup[];
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const SPACING = 24;
const GROUP_PADDING = 24;
const GROUP_GAP = 26;
const MIN_GROUP_RADIUS = 58;
/** The link types the server adds from a project to its own items. The circle already says this. */
const MEMBERSHIP = new Set(["project_scope", "context_of"]);

type Point = { x: number; y: number };

function spiral(index: number, spacing: number): Point {
  const distance = spacing * Math.sqrt(index + 0.5);
  return { x: distance * Math.cos(index * GOLDEN_ANGLE), y: distance * Math.sin(index * GOLDEN_ANGLE) };
}

export function linkEnd(end: GraphLink["source"] | MapLink["source"]): number {
  return typeof end === "number" ? end : end.id;
}

function layoutGroup(nodes: MapNode[], links: MapLink[], clusters: Cluster[]): number {
  const ids = new Set(nodes.map((n) => n.id));
  const inner = links
    .filter((l) => ids.has(linkEnd(l.source)) && ids.has(linkEnd(l.target)))
    .map((l) => ({ source: linkEnd(l.source), target: linkEnd(l.target) }));

  const simulation = forceSimulation<MapNode>(nodes)
    .force("x", forceX<MapNode>(0).strength(0.035))
    .force("y", forceY<MapNode>(0).strength(0.035))
    .force("collide", forceCollide<MapNode>((n) => n.r + (n.importance >= 5 ? 16 : 9)).iterations(2))
    .force("link", forceLink<MapNode, { source: number; target: number }>(inner).id((n) => n.id).distance(48).strength(0.12))
    .force("cluster", buildClusterForce(clusters, clusters.length > 0))
    .stop();
  simulation.tick(nodes.length > 600 ? 80 : 220);

  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  let radius = 0;
  for (const n of nodes) {
    n.x -= cx;
    n.y -= cy;
    radius = Math.max(radius, Math.hypot(n.x, n.y) + n.r);
  }
  return Math.max(MIN_GROUP_RADIUS, radius + GROUP_PADDING);
}

function placeGroups(groups: MapGroup[]): void {
  const average = groups.reduce((sum, g) => sum + g.r, 0) / Math.max(1, groups.length);
  groups.forEach((g, i) => Object.assign(g, i === 0 ? { x: 0, y: 0 } : spiral(i, average * 1.6)));
  forceSimulation<MapGroup>(groups)
    // A weaker pull sideways gives a wide map, which fits a wide screen.
    .force("x", forceX<MapGroup>(0).strength(0.05))
    .force("y", forceY<MapGroup>(0).strength(0.1))
    .force("collide", forceCollide<MapGroup>((g) => g.r + GROUP_GAP).iterations(4))
    .stop()
    .tick(300);
}

export function layoutMap(data: GraphData, clusters: Cluster[] = []): MapLayout {
  const clusterOf = new Map(clusters.flatMap((c) => c.node_ids.map((id) => [id, c.id] as const)));
  const members = new Map<string | null, MapNode[]>();

  const items = data.nodes.filter((n) => !("is_project" in n));
  for (const n of [...items].sort((a, b) => b.importance - a.importance || a.id - b.id)) {
    const key = n.project_scope ?? null;
    const group = members.get(key) ?? [];
    const at = spiral(group.length, SPACING);
    group.push({ ...n, ...at, fx: at.x, fy: at.y, r: nodeRadius(n.importance, false, "is_context" in n), clusterId: clusterOf.get(n.id) });
    members.set(key, group);
  }

  const known = new Set(items.map((n) => n.id));
  const links: MapLink[] = data.links
    .filter((l) => !MEMBERSHIP.has(l.type) && known.has(linkEnd(l.source)) && known.has(linkEnd(l.target)))
    .map((l) => ({ ...l, source: linkEnd(l.source), target: linkEnd(l.target) }));

  const groups: MapGroup[] = [...members].map(([key, nodes]) => {
    // d3 treats fx/fy as pinned, so they are set only once the layout is final.
    for (const n of nodes) Object.assign(n, { fx: undefined, fy: undefined });
    return {
      key,
      label: key === null ? "Every project" : key.split("/").pop() || key,
      x: 0,
      y: 0,
      r: layoutGroup(nodes, links, clusters),
    };
  });
  groups.sort((a, b) => b.r - a.r);
  placeGroups(groups);

  for (const g of groups) {
    for (const n of members.get(g.key) ?? []) {
      n.x += g.x;
      n.y += g.y;
      n.fx = n.x;
      n.fy = n.y;
    }
  }
  return { nodes: [...members.values()].flat(), links, groups };
}

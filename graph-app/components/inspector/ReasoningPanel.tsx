import { KindDot } from "@/components/Page";
import type { ReasoningPair, ReasoningResult } from "@/lib/types";
import { SectionLabel } from "./shared";

/** What the server found by following links from one memory, two steps out. */
export function ReasoningPanel({ result, onNodeClick }: { result: ReasoningResult; onNodeClick: (id: number) => void }) {
  // The first entry is the memory itself.
  const reached = result.chain.slice(1);
  if (reached.length === 0) return <p className="text-sm text-[var(--text-muted)]">Nothing is linked to this memory.</p>;

  return (
    <div className="space-y-5">
      <Pairs title="Conflicts along the way" pairs={result.conflicts} between="conflicts with" />
      <div>
        <SectionLabel>Reached within two links</SectionLabel>
        {reached.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onNodeClick(m.id)}
            className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-2.5 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-[var(--bg-tertiary)]"
          >
            <KindDot kind={m.category} className="mt-1.5 h-2 w-2" />
            <span className="line-clamp-3 min-w-0 flex-1">{m.content}</span>
          </button>
        ))}
      </div>
      <Pairs title="Back each other up" pairs={result.reinforcements} between="and" />
    </div>
  );
}

function Pairs({ title, pairs, between }: { title: string; pairs: ReasoningPair[]; between: string }) {
  // The server lists a link once from each side.
  const unique = [...new Map(pairs.map((p) => [[p.a.id, p.b.id].sort((x, y) => x - y).join("-"), p])).values()];
  if (unique.length === 0) return null;
  return (
    <div>
      <SectionLabel>{title}</SectionLabel>
      <ul className="space-y-3 text-sm">
        {unique.map((p) => (
          <li key={`${p.a.id}-${p.b.id}`}>
            {p.a.content} <span className="text-[var(--text-muted)]">{between}</span> {p.b.content}
          </li>
        ))}
      </ul>
    </div>
  );
}

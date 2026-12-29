import Link from "next/link";
import type { ContextNode } from "@/lib/types";
import { shortName } from "@/lib/words";
import { RelativeTime } from "./shared";

const MEANING: Record<string, string> = {
  goal: "What this project is trying to achieve.",
  decision: "A choice that was made on purpose.",
  gotcha: "Something that can go wrong, to watch out for.",
  progress: "What was done in a recent session.",
};

/** A goal, decision, gotcha or progress note from a project. */
export function ContextPanel({ node }: { node: ContextNode }) {
  return (
    <div>
      <p className="whitespace-pre-wrap text-base leading-relaxed [overflow-wrap:anywhere]">{node.content}</p>
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        {node.project_scope && (
          <>
            <Link href={`/projects/${encodeURIComponent(node.project_scope)}`} className="hover:text-[var(--accent)]">{shortName(node.project_scope)}</Link>
            {" · "}
          </>
        )}
        saved <RelativeTime iso={node.created_at} />
        {node.permanent && " · always kept"}
      </p>
      {MEANING[node.category] && <p className="mt-4 text-sm text-[var(--text-muted)]">{MEANING[node.category]}</p>}
    </div>
  );
}

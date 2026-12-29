import { KindDot } from "@/components/Page";
import { capitalize } from "@/lib/relationWords";
import { shortName } from "@/lib/words";

/** One found memory, as Search and Ask list it. */
export default function Hit({ text, kind, project, note }: { text: string; kind: string; project: string | null; note?: string }) {
  return (
    <span className="flex w-full min-w-0 items-start gap-3 text-left text-sm">
      <KindDot kind={kind} className="mt-1.5" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 [overflow-wrap:anywhere]">{text}</span>
        <span className="text-xs text-[var(--text-muted)]">{capitalize(kind)} · {project ? shortName(project) : "Every project"}</span>
      </span>
      {note && <span className="shrink-0 text-xs leading-5 text-[var(--text-muted)]">{note}</span>}
    </span>
  );
}

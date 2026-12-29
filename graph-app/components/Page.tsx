/** The building blocks every screen except the map shares. */

import { cn } from "@/lib/utils";
import { nodeColor } from "@/lib/nodeColors";

export function Page({ title, summary, actions, children, className }: {
  title: string;
  summary?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="custom-scrollbar h-full min-w-0 flex-1 overflow-y-auto">
      <div className={cn("mx-auto max-w-4xl space-y-8 px-5 pb-12 pt-5", className)}>
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="mr-auto min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight" title={title}>{title}</h1>
            {summary && <p className="mt-1 text-sm text-[var(--text-muted)]">{summary}</p>}
          </div>
          {actions}
        </header>
        {children}
      </div>
    </div>
  );
}

export function Section({ title, note, aside, children }: {
  title: string;
  note?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {note && <p className="mt-0.5 text-sm text-[var(--text-muted)]">{note}</p>}
        </div>
        {aside && <div className="shrink-0 text-sm text-[var(--text-muted)]">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** A raised area. Rows inside it are separated by thin lines. */
export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg bg-[var(--bg-secondary)]", className)}>{children}</div>;
}

export function Rows({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-lg bg-[var(--bg-secondary)]">{children}</ul>;
}

export function KindDot({ kind, className }: { kind: string; className?: string }) {
  return <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", className)} style={{ backgroundColor: nodeColor(kind) }} />;
}

export function Chip({ pressed, kind, onClick, children }: {
  pressed: boolean;
  /** Shows the color of this memory kind. */
  kind?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "flex h-7 items-center gap-2 rounded-full px-3 text-sm transition-colors",
        pressed ? "bg-[var(--bg-tertiary)] text-[var(--text-primary)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
      )}
    >
      {kind && <KindDot kind={kind} />}
      {children}
    </button>
  );
}

/** A quiet line for loading, empty and failed states. */
export function Note({ children, alert }: { children: React.ReactNode; alert?: boolean }) {
  return (
    <p role={alert ? "alert" : undefined} className={cn("text-sm", alert ? "text-destructive" : "text-[var(--text-muted)]")}>
      {children}
    </p>
  );
}

/** Holds the side panel: beside the content on wide screens, over it on narrow ones. */
export function PanelSlot({ children }: { children: React.ReactNode }) {
  return (
    <div className="enter-panel absolute inset-y-0 right-0 z-20 w-[380px] max-w-full shrink-0 lg:static">{children}</div>
  );
}

export const fieldClass =
  "h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] px-3 text-sm outline-none placeholder:text-[var(--text-muted)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-60";

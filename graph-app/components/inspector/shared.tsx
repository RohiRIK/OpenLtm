import { ago, parseTime } from "@/lib/time";
import { cn } from "@/lib/utils";

export function ConfidenceBar({ v }: { v: number }) {
  const pct = Math.round(v * 100);
  const clamped = Math.max(0, Math.min(1, v));
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 bg-white/10 rounded-full h-1.5 overflow-hidden">
        <div className="bg-primary h-full rounded-full" style={{ width: `${clamped * 100}%` }} />
      </div>
      <span className="text-xs text-muted-foreground font-mono w-8 text-right">{pct}%</span>
    </div>
  );
}

export function TagChip({ name }: { name: string }) {
  return (
    <span className="inline-flex items-center gap-1 bg-white/5 border border-white/10 text-foreground text-xs px-2 py-0.5 rounded-full">
      <span className="text-muted-foreground">#</span>
      {name}
    </span>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-1.5 text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export function MetaRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2 py-1.5 border-b border-border/60 last:border-0">
      <span className="text-xs text-muted-foreground shrink-0">{label}</span>
      <span className="text-xs text-muted-foreground text-right">{children}</span>
    </div>
  );
}

export function RelativeTime({ iso }: { iso: string }) {
  return <span title={parseTime(iso).toLocaleString()}>{ago(iso)}</span>;
}

export function PanelButton({ pressed, disabled, onClick, children }: {
  /** Set only for buttons that stay on or off. */
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "h-8 rounded-full bg-[var(--bg-tertiary)] px-3 text-sm transition-colors hover:text-[var(--accent)] disabled:opacity-50",
        pressed && "text-[var(--accent)] ring-1 ring-[var(--accent)]",
      )}
    >
      {children}
    </button>
  );
}

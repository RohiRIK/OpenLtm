"use client";

import { useState } from "react";
import { KindDot, Note, Rows, Section } from "@/components/Page";
import { PanelButton } from "@/components/inspector/shared";
import { api } from "@/lib/api";
import type { HealthAtRisk } from "@/lib/types";
import { shortName } from "@/lib/words";

const VISIBLE = 5;

/** Memories with low confidence, each with a way to keep or delete it. */
export default function FadingMemories({ memories, onChange }: { memories: HealthAtRisk[]; onChange: () => void }) {
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (memories.length === 0) return null;

  async function act(id: number, action: () => Promise<unknown>, failure: string): Promise<void> {
    setBusy(id);
    setError(null);
    try {
      await action();
      onChange();
    } catch {
      setError(failure);
    } finally {
      setBusy(null);
    }
  }

  function remove(m: HealthAtRisk): void {
    if (!confirm(`Delete this memory?\n\n"${m.content.slice(0, 60)}"\n\nThis cannot be undone.`)) return;
    void act(m.id, () => api.deleteMemory(m.id), "Could not delete this memory.");
  }

  const shown = all ? memories : memories.slice(0, VISIBLE);
  return (
    <Section title="Fading memories" note="Confidence in these is low. Keep the ones that are still true.">
      {error && <div className="mb-3"><Note alert>{error}</Note></div>}
      <Rows>
        {shown.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
            <KindDot kind={m.category} />
            <div className="min-w-48 flex-1">
              <p className="line-clamp-2 text-sm">{m.content}</p>
              <p className="text-xs text-[var(--text-muted)]">{m.project_scope ? shortName(m.project_scope) : "Every project"}</p>
            </div>
            <div className="flex gap-2">
              <PanelButton disabled={busy !== null} onClick={() => void act(m.id, () => api.boostMemory(m.id), "Could not keep this memory.")}>Keep</PanelButton>
              <PanelButton disabled={busy !== null} onClick={() => remove(m)}>Delete</PanelButton>
            </div>
          </li>
        ))}
      </Rows>
      {memories.length > VISIBLE && (
        <button type="button" onClick={() => setAll(!all)} className="mt-3 text-sm text-[var(--accent)] hover:underline">
          {all ? "Show fewer" : `Show all ${memories.length}`}
        </button>
      )}
    </Section>
  );
}

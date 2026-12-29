"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { KindDot, Note, Page, Rows } from "@/components/Page";
import { PanelButton } from "@/components/inspector/shared";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { capitalize } from "@/lib/relationWords";
import { ago, parseTime } from "@/lib/time";
import type { PendingMemory } from "@/lib/types";
import { count, shortName } from "@/lib/words";

const SAME_MEANING = 0.95;

/** A possible duplicate waits here as an entry of its own. Accepting it merges the two memories it names. */
const isDuplicate = (m: PendingMemory): boolean => m.source?.startsWith("dedup:") ?? false;

export default function InboxPage() {
  const [pending, setPending] = useState<PendingMemory[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setPending(await api.pending()); }
    catch { setError("The memory server did not answer. Reload the page to try again."); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  /** Always reloads, so the list is right even when only part of the work succeeded. */
  async function run(action: () => Promise<unknown>, failure: string): Promise<void> {
    setBusy(true);
    setError(null);
    try { await action(); }
    catch { setError(failure); }
    await load();
    setBusy(false);
  }

  const memories = pending?.filter((m) => !isDuplicate(m)) ?? [];
  const duplicates = pending?.filter(isDuplicate) ?? [];

  return (
    <Page
      title="Inbox"
      summary="Memories your agents suggest. They are used only after you keep them."
      actions={
        <div className="flex gap-2">
          {duplicates.length > 0 && (
            <Button
              variant="secondary" size="sm" disabled={busy}
              title="Merges only pairs that are at least 95% alike"
              onClick={() => void run(() => api.mergeAll(SAME_MEANING), "Could not merge the duplicates.")}
            >
              Merge clear duplicates
            </Button>
          )}
          {memories.length > 1 && (
            <Button size="sm" disabled={busy} onClick={() => void run(() => Promise.all(memories.map((m) => api.approveMemory(m.id))), "Some memories could not be kept.")}>
              Keep all {memories.length}
            </Button>
          )}
        </div>
      }
    >
      {error && <Note alert>{error}</Note>}
      {!pending && !error && <Note>Loading…</Note>}
      {pending?.length === 0 && (
        <div className="py-16 text-center">
          <p className="font-medium">Nothing to review</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            New suggestions appear after a <Link href="/settings/health" className="text-[var(--accent)] hover:underline">cleanup</Link>.
          </p>
        </div>
      )}
      {pending && pending.length > 0 && (
        <Rows>
          {[...memories, ...duplicates].map((m) => (
            <li key={m.id} className="flex flex-wrap items-start gap-x-6 gap-y-3 px-4 py-4">
              <div className="min-w-60 flex-1">
                <p className="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">{m.content}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-[var(--text-muted)]">
                  <KindDot kind={m.category} />
                  <span title={parseTime(m.created_at).toLocaleString()}>
                    {[
                      ...(isDuplicate(m)
                        ? ["Possible duplicate"]
                        : [capitalize(m.category), m.project_scope ? shortName(m.project_scope) : "Every project"]),
                      `suggested ${ago(m.created_at)}`,
                    ].join(" · ")}
                  </span>
                </p>
              </div>
              <div className="flex gap-2">
                <PanelButton disabled={busy} onClick={() => void run(() => api.approveMemory(m.id), isDuplicate(m) ? "Could not merge these memories." : "Could not keep this memory.")}>
                  {isDuplicate(m) ? "Merge" : "Keep"}
                </PanelButton>
                <PanelButton disabled={busy} onClick={() => void run(() => api.deleteMemory(m.id), "Could not remove this suggestion.")}>
                  {isDuplicate(m) ? "Keep both" : "Discard"}
                </PanelButton>
              </div>
            </li>
          ))}
        </Rows>
      )}
      {pending && pending.length > 0 && <Note>{count(pending.length, "suggestion")} waiting.</Note>}
    </Page>
  );
}

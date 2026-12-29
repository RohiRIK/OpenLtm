"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { KindDot, Note, Panel, Rows, Section } from "@/components/Page";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ago, parseTime } from "@/lib/time";
import type { JanitorRunResult, JanitorStatus, SupersededMemory } from "@/lib/types";
import { count, shortName } from "@/lib/words";

const POLL_MS = 2000;

function describe(r: JanitorRunResult): string {
  const done = [
    r.embed.embedded > 0 && `prepared ${count(r.embed.embedded, "memory", "memories")} for search`,
    r.decay.deprecated > 0 && `retired ${count(r.decay.deprecated, "unused memory", "unused memories")}`,
    r.promote.promoted > 0 && `added ${count(r.promote.promoted, "suggestion")} to your Inbox`,
    r.dedup.candidatesFound > 0 && `found ${count(r.dedup.candidatesFound, "possible duplicate")}`,
  ].filter(Boolean);
  return done.length > 0 ? `Done: ${done.join(", ")}.` : "Done. Nothing needed cleaning up.";
}

export default function CleanupSettings() {
  const [status, setStatus] = useState<JanitorStatus | null>(null);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.janitorStatus()
      .then((s) => { if (alive) { setStatus(s); setRunning(s.running); } })
      .catch(() => { if (alive) setError("The memory server did not answer. Reload the page to try again."); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      api.janitorStatus().then((s) => {
        if (s.running) return;
        setStatus(s);
        setRunning(false);
        setFinished(true);
      }).catch(() => { /* Asks again on the next tick. */ });
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [running]);

  async function start(): Promise<void> {
    setError(null);
    setFinished(false);
    try {
      await api.runJanitor();
      setRunning(true);
    } catch {
      setError("Could not start. Another cleanup may be running already.");
    }
  }

  const result = finished ? status?.lastResult : null;
  return (
    <div className="space-y-8">
      <Section title="Clean up now" note="Retires unused memories, suggests new ones for your Inbox and looks for duplicates.">
        <Panel className="flex flex-wrap items-center gap-4 p-5">
          <p role="status" className="min-w-0 flex-1 text-sm">
            {running ? "Cleaning up. You can leave this page."
              : result ? describe(result)
              : status?.lastRun ? <span title={parseTime(status.lastRun).toLocaleString()}>Last cleanup: {ago(status.lastRun)}</span>
              : "No cleanup since this app started."}
          </p>
          <Button size="sm" disabled={running} onClick={() => void start()}>{running ? "Cleaning up…" : "Clean up"}</Button>
        </Panel>
        {error && <div className="mt-3"><Note alert>{error}</Note></div>}
        {result && result.errors.length > 0 && (
          <div className="mt-3"><Note alert>Some steps failed: {result.errors.join("; ")}</Note></div>
        )}
        <p className="mt-3 text-sm text-[var(--text-muted)]">
          Set a timer in <Link href="/settings" className="text-[var(--accent)] hover:underline">General</Link>.
        </p>
      </Section>
      <Replaced />
    </div>
  );
}

/** Old versions stay in the database, but agents no longer use them. */
function Replaced() {
  const [memories, setMemories] = useState<SupersededMemory[]>([]);
  useEffect(() => {
    let alive = true;
    api.supersededMemories().then((m) => { if (alive) setMemories(m); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  if (memories.length === 0) return null;
  return (
    <Section title="Replaced memories" note="A newer memory took their place, so agents no longer use them." aside={memories.length}>
      <Rows>
        {memories.map((m) => (
          <li key={m.id} className="flex items-start gap-3 px-4 py-3 text-sm">
            <KindDot kind={m.category} className="mt-1.5" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{m.content}</span>
            <span className="shrink-0 text-[var(--text-muted)]">{m.project_scope ? shortName(m.project_scope) : "Every project"}</span>
          </li>
        ))}
      </Rows>
    </Section>
  );
}

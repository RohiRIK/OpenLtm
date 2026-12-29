"use client";

import { useEffect, useState } from "react";
import { fieldClass, Note, Section } from "@/components/Page";
import { api } from "@/lib/api";
import type { ConfigExplorerData } from "@/lib/types";

interface Entry { id: string; name: string; text: string; path?: string }

function groups(data: ConfigExplorerData): { title: string; entries: Entry[] }[] {
  return [
    { title: "Skills", entries: data.skills.map((s) => ({ id: s.path, name: s.slashCommand ? `${s.name} (${s.slashCommand})` : s.name, text: s.description, path: s.path })) },
    { title: "Agents", entries: data.agents.map((a) => ({ id: a.path, name: a.name, text: a.description, path: a.path })) },
    { title: "Hooks", entries: data.hooks.map((h, i) => ({ id: `${h.event}-${i}`, name: h.matcher ? `${h.event}: ${h.matcher}` : h.event, text: h.description })) },
    { title: "Rules", entries: data.rules.map((r) => ({ id: r.path, name: r.name, text: r.content, path: r.path })) },
  ];
}

export default function AdvancedSettings() {
  const [data, setData] = useState<ConfigExplorerData | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    api.configExplorer()
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  if (failed) return <Note alert>The memory server did not answer. Reload the page to try again.</Note>;
  if (!data) return <Note>Loading…</Note>;

  const q = query.trim().toLowerCase();
  const found = groups(data)
    .map(({ title, entries }) => ({ title, entries: entries.filter((e) => `${e.name} ${e.text}`.toLowerCase().includes(q)) }))
    .filter(({ entries }) => entries.length > 0);

  return (
    <div className="space-y-6">
      <Note>What Claude Code loads on this computer. Useful when something does not run as expected.</Note>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a skill, agent, hook or rule" aria-label="Find a skill, agent, hook or rule" className={fieldClass} />
      {found.length === 0 && <Note>{q ? "Nothing matches." : "Nothing is installed."}</Note>}
      {found.map(({ title, entries }) => (
        <Section key={title} title={title} aside={entries.length}>
          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-lg bg-[var(--bg-secondary)]">
            {entries.map((e) => (
              <details key={e.id}>
                <summary className="cursor-pointer px-4 py-3 text-sm transition-colors hover:bg-[var(--bg-tertiary)]">{e.name}</summary>
                <div className="space-y-2 px-4 pb-4 text-sm text-[var(--text-muted)] [overflow-wrap:anywhere]">
                  <p className="max-h-96 overflow-y-auto whitespace-pre-wrap leading-relaxed">{e.text || "No description."}</p>
                  {e.path && <p className="text-xs">{e.path}</p>}
                </div>
              </details>
            ))}
          </div>
        </Section>
      ))}
    </div>
  );
}

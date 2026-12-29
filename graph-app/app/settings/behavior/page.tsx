"use client";

import { useEffect, useId, useState } from "react";
import { Note, Rows } from "@/components/Page";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import type { ClaudeLtmConfig } from "@/lib/types";

const SWITCHES = [
  {
    key: "autoRelate",
    label: "Link related memories",
    note: "When a memory is saved, find similar ones and link them. Needs an AI model.",
  },
  {
    key: "graphReasoning",
    label: "Use links at the start of a session",
    note: "Also tell the agent which memories support or contradict each other.",
  },
] as const;

export default function BehaviorSettings() {
  const [config, setConfig] = useState<ClaudeLtmConfig | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.getConfig()
      .then((c) => { if (alive) setConfig(c.ltm); })
      .catch(() => { if (alive) setError("The memory server did not answer. Reload the page to try again."); });
    return () => { alive = false; };
  }, []);

  async function save(change: Partial<ClaudeLtmConfig>, previous: ClaudeLtmConfig): Promise<void> {
    setConfig({ ...previous, ...change });
    setError(null);
    try {
      await api.updateConfig(change);
    } catch {
      setConfig(previous);
      setError("Could not save this change.");
    }
  }

  return (
    <div className="space-y-4">
      <Note>These apply to every project. Changes are saved right away.</Note>
      {error && <Note alert>{error}</Note>}
      {config && (
        <Rows>
          {SWITCHES.map(({ key, label, note }) => (
            <SwitchRow key={key} label={label} note={note} checked={config[key]} onChange={(on) => void save({ [key]: on }, config)} />
          ))}
          <TopMemories key={config.injectTopN} saved={config.injectTopN} onSave={(n) => void save({ injectTopN: n }, config)} />
        </Rows>
      )}
    </div>
  );
}

function SwitchRow({ label, note, checked, onChange }: { label: string; note: string; checked: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <li className="flex items-center justify-between gap-6 px-5 py-4">
      <div>
        <label htmlFor={id} className="font-medium">{label}</label>
        <p className="mt-0.5 text-sm text-[var(--text-muted)]">{note}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </li>
  );
}

function TopMemories({ saved, onSave }: { saved: number; onSave: (n: number) => void }) {
  const [value, setValue] = useState(saved);
  return (
    <li className="px-5 py-4">
      <div className="flex items-center justify-between gap-6">
        <div>
          <p className="font-medium">Memories at the start of a session</p>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">How many the agent sees before it starts. It can look up the rest.</p>
        </div>
        <span className="tabular-nums">{value}</span>
      </div>
      <Slider
        aria-label="Memories at the start of a session"
        className="mt-3 py-2"
        min={1}
        max={Math.max(50, saved)}
        step={1}
        value={[value]}
        onValueChange={([n]) => setValue(n!)}
        onValueCommit={([n]) => onSave(n!)}
      />
    </li>
  );
}

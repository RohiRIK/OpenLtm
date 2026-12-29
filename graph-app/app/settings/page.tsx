"use client";

import { useEffect, useState } from "react";
import { Note, Panel, Section } from "@/components/Page";
import SettingsForm from "@/components/SettingsForm";
import { PanelButton } from "@/components/inspector/shared";
import { api } from "@/lib/api";
import type { SettingsModels, StorageInfo } from "@/lib/types";

function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit === 0 || value >= 10 ? 0 : 1)} ${units[unit]}`;
}

export default function GeneralSettings() {
  const [form, setForm] = useState<{ settings: Record<string, string>; models: SettingsModels } | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([api.getSettings(), api.getModels()])
      .then(([settings, models]) => { if (alive) setForm({ settings, models }); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  async function save(settings: Record<string, string>): Promise<void> {
    setSaving(true);
    try { await api.updateSettings(settings); }
    finally { setSaving(false); }
  }

  return (
    <div className="space-y-8">
      {failed && <Note alert>The memory server did not answer. Reload the page to try again.</Note>}
      {!failed && !form && <Note>Loading…</Note>}
      {form && <SettingsForm settings={form.settings} models={form.models} onSave={save} saving={saving} />}
      <Storage />
    </div>
  );
}

function Storage() {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    // The form above already reports a server that does not answer.
    api.storage().then((s) => { if (alive) setInfo(s); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  if (!info) return null;

  async function reveal(path: string): Promise<void> {
    setError(null);
    const res = await api.reveal(path).catch(() => ({ ok: false }));
    if (!res.ok) setError("Could not open the folder.");
  }

  return (
    <Section title="Storage" note="One file on this computer holds every memory.">
      <Panel className="flex flex-wrap items-center gap-4 p-5">
        <div className="min-w-0 flex-1">
          <p className="text-sm [overflow-wrap:anywhere]">{info.path}</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{formatBytes(info.size)}</p>
        </div>
        <PanelButton onClick={() => void reveal(info.path)}>Show in folder</PanelButton>
      </Panel>
      {error && <div className="mt-3"><Note alert>{error}</Note></div>}
    </Section>
  );
}

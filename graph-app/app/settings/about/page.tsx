"use client";

import { useEffect, useState } from "react";
import { Rows } from "@/components/Page";
import { api } from "@/lib/api";
import { parseTime } from "@/lib/time";
import type { Capabilities } from "@/lib/types";

type AboutData = Awaited<ReturnType<typeof api.about>>;

const LINKS = [
  { href: "https://github.com/RohiRIK/OpenLtm/blob/main/CHANGELOG.md", label: "What's new" },
  { href: "https://github.com/RohiRIK/OpenLtm/issues", label: "Send feedback" },
];

function formatTime(value: string): string {
  const time = parseTime(value);
  return Number.isNaN(time.getTime()) ? value : time.toLocaleString();
}

export default function AboutSettings() {
  const [data, setData] = useState<AboutData | null>(null);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let alive = true;
    api.about().then(
      (value) => { if (alive) setData(value); },
      () => { if (alive) setUnavailable(true); },
    );
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    api.capabilities().then((c) => { if (alive) setCapabilities(c); });
    return () => { alive = false; };
  }, []);

  const fallback = unavailable ? "Unavailable" : "Loading…";
  const rows = [
    ["Version", data?.version ?? fallback],
    ["Database version", data ? (data.schemaVersion != null ? `v${data.schemaVersion}` : "Unavailable") : fallback],
    ["Last lookup by an agent", data ? (data.lastRecall ? formatTime(data.lastRecall) : "Not recorded") : fallback],
    ...(capabilities ? [
      ["Similarity index", capabilities.vec ? "On" : "Off"],
      ["Instant updates from agents", capabilities.live ? "On" : "Off"],
    ] : []),
    ["License", "MIT"],
  ];

  return (
    <div className="space-y-6">
      <Rows>
        {rows.map(([label, value]) => (
          <li key={label} className="flex justify-between gap-6 px-5 py-3 text-sm">
            <span className="text-[var(--text-muted)]">{label}</span>
            <span className="text-right">{value}</span>
          </li>
        ))}
      </Rows>
      <div className="flex gap-6 text-sm">
        {LINKS.map(({ href, label }) => (
          <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="text-[var(--accent)] hover:underline">{label}</a>
        ))}
      </div>
      <p className="text-sm text-[var(--text-muted)]">Built by RohiRIK</p>
    </div>
  );
}

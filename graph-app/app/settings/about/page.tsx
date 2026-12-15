"use client";

import { useEffect, useState } from "react";
import { MessageCircle, FileText, Heart, ExternalLink } from "lucide-react";
import { api } from "@/lib/api";

type AboutData = Awaited<ReturnType<typeof api.about>>;

export default function AboutSection() {
  const [data, setData] = useState<AboutData | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let alive = true;
    api.about().then(
      (value) => { if (alive) setData(value); },
      () => { if (alive) setUnavailable(true); },
    );
    return () => { alive = false; };
  }, []);

  const fallback = unavailable ? "Unavailable" : "Loading…";
  const lastRecall = data?.lastRecall
    ? (Number.isNaN(Date.parse(data.lastRecall)) ? data.lastRecall : new Date(data.lastRecall).toLocaleString())
    : data ? "Not recorded" : fallback;

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-3">Build info</h2>
        <dl className="grid grid-cols-2 gap-3 text-xs">
          <Row label="Version" value={data?.version ?? fallback} mono />
          <Row label="DB schema" value={data?.schemaVersion != null ? `v${data.schemaVersion}` : data ? "Unavailable" : fallback} mono />
          <Row label="License" value="MIT" />
          <Row label="Last recall" value={lastRecall} mono />
        </dl>
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-5 space-y-2">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Resources</h2>
        <a
          href="https://github.com/RohiRIK/OpenLtm/issues"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 text-xs text-[var(--accent-blue)] hover:underline"
        >
          <MessageCircle className="w-3.5 h-3.5" /> Send feedback
          <ExternalLink className="w-3 h-3" />
        </a>
        <a
          href="https://github.com/RohiRIK/OpenLtm/blob/main/CHANGELOG.md"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 text-xs text-[var(--accent-blue)] hover:underline"
        >
          <FileText className="w-3.5 h-3.5" /> What's new
          <ExternalLink className="w-3 h-3" />
        </a>
      </section>

      <p className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
        Built with <Heart className="w-3 h-3 text-red-500" /> by RohiRIK
      </p>
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-[var(--text-muted)] text-[10px] uppercase tracking-widest mb-1">{label}</dt>
      <dd className={mono ? "font-mono text-[var(--text-primary)]" : "text-[var(--text-primary)]"}>{value}</dd>
    </div>
  );
}

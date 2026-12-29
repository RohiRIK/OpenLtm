"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { fieldClass, Note, Page, Rows } from "@/components/Page";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ago, parseTime } from "@/lib/time";
import type { CollectionField, CollectionRecords, CollectionSummary } from "@/lib/types";
import { capitalize } from "@/lib/relationWords";
import { cn } from "@/lib/utils";
import { count, shortName } from "@/lib/words";

const TYPING_PAUSE_MS = 200;

const scopeName = (c: CollectionSummary): string => (c.project_scope ? shortName(c.project_scope) : "Every project");

const ORIGINS: Record<string, string> = {
  "owner-statement": "You",
  "agent-observation": "An agent",
  "external-source": "An outside source",
  proposal: "A suggestion",
  "historical-approval": "An earlier approval",
};
const originName = (origin: string | null): string => (origin ? ORIGINS[origin] ?? origin : "Unknown");

function cellText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export default function CollectionsPage() {
  return <Suspense><Collections /></Suspense>;
}

function Collections() {
  const openId = Number(useSearchParams().get("collection")) || null;
  const [collections, setCollections] = useState<CollectionSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setCollections(await api.collections());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const open = collections?.find((c) => c.id === openId);
  if (open) return <Collection key={open.id} collection={open} onChange={load} />;

  const sorted = [...(collections ?? [])].sort((a, b) => a.status.localeCompare(b.status) || a.name.localeCompare(b.name));
  return (
    <Page title="Collections" summary="Tables your agents keep for facts that share a shape, such as servers or releases.">
      {failed && <Note alert>The memory server did not answer. Reload the page to try again.</Note>}
      {!failed && !collections && <Note>Loading…</Note>}
      {collections && openId !== null && <Note alert>This collection no longer exists.</Note>}
      {collections?.length === 0 && (
        <div className="py-16 text-center">
          <p className="font-medium">No collections yet</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">An agent creates one when it has several facts of the same kind to save.</p>
        </div>
      )}
      {sorted.length > 0 && (
        <Rows>
          {sorted.map((c) => (
            <li key={c.id}>
              <Link href={`/collections?collection=${c.id}`} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-[var(--bg-tertiary)]">
                <span className={cn("min-w-0 flex-1", c.status === "archived" && "text-[var(--text-muted)]")}>
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block text-sm text-[var(--text-muted)]">
                    {[count(c.record_count, "record"), scopeName(c), ...(c.status === "archived" ? ["archived"] : [])].join(" · ")}
                  </span>
                </span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              </Link>
            </li>
          ))}
        </Rows>
      )}
    </Page>
  );
}

function Collection({ collection: c, onChange }: { collection: CollectionSummary; onChange: () => Promise<void> }) {
  const [records, setRecords] = useState<CollectionRecords | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const words = text.trim();

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      api.collectionRecords(c.id, words)
        .then((r) => { if (alive) { setRecords(r); setError(null); } })
        .catch(() => { if (alive) setError("Could not load the records."); });
    }, words ? TYPING_PAUSE_MS : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [c.id, words]);

  const archived = c.status === "archived";
  async function toggleArchived(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await api.setCollectionArchived(c.id, !archived);
      await onChange();
    } catch {
      setError(archived ? "Could not restore this collection." : "Could not archive this collection.");
    } finally {
      setBusy(false);
    }
  }

  const warnings = [...new Set(records?.records.flatMap((r) => r.authority_note ?? []))];
  return (
    <Page
      title={c.name}
      className="max-w-6xl space-y-5"
      summary={c.description}
      actions={
        <Button variant="secondary" size="sm" disabled={busy} title={archived ? undefined : "Agents stop using it. You can restore it here."} onClick={() => void toggleArchived()}>
          {archived ? "Restore" : "Archive"}
        </Button>
      }
    >
      <Link href="/collections" className="flex w-fit items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]">
        <ChevronLeft aria-hidden className="h-4 w-4" /> All collections
      </Link>
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Find a record" aria-label="Find a record" className={cn(fieldClass, "max-w-sm")} />
      {error && <Note alert>{error}</Note>}
      {warnings.map((w) => <Note key={w}>{w}</Note>)}
      {!records && !error && <Note>Loading…</Note>}
      {records?.records.length === 0 && <Note>{words ? "No record matches." : "No records yet."}</Note>}
      {records && records.records.length > 0 && <Records fields={c.fields} records={records.records} />}
      {records && !words && records.records.length < c.record_count && <Note>Showing the first {records.records.length} of {c.record_count}. Search to find the rest.</Note>}
      <Setup collection={c} />
    </Page>
  );
}

function Records({ fields, records }: { fields: CollectionField[]; records: CollectionRecords["records"] }) {
  return (
    <div className="overflow-x-auto rounded-lg bg-[var(--bg-secondary)]">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
            {[...fields.map((f) => f.name), "From", "Updated"].map((h, i) => <th key={i} className="whitespace-nowrap px-4 py-2.5 font-normal">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {records.map((r) => (
            <tr key={r.id} className={r.status === "archived" ? "text-[var(--text-muted)]" : undefined}>
              {fields.map((f) => (
                <td key={f.name} className="px-4 py-3 align-top"><span className="block w-max min-w-24 max-w-72 [overflow-wrap:anywhere]">{cellText(r.data[f.name])}</span></td>
              ))}
              <td className="whitespace-nowrap px-4 py-3 align-top text-[var(--text-muted)]">{originName(r.origin)}{r.status === "archived" && ", archived"}</td>
              <td className="whitespace-nowrap px-4 py-3 align-top text-[var(--text-muted)]" title={parseTime(r.updated_at).toLocaleString()}>{ago(r.updated_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Setup({ collection: c }: { collection: CollectionSummary }) {
  const facts = [
    ["Project", scopeName(c)],
    ["Created by", c.created_by ?? originName(c.origin)],
    ["Version", String(c.version)],
    ["Identified by", c.key_field ?? "Nothing, so records can repeat"],
    ...(c.indexes.length > 0 ? [["Indexed", c.indexes.join(", ")]] : []),
  ];
  return (
    <details>
      <summary className="cursor-pointer text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]">How this collection is set up</summary>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-lg bg-[var(--bg-secondary)] p-5 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="contents"><dt className="text-[var(--text-muted)]">{label}</dt><dd>{value}</dd></div>
        ))}
        {c.fields.map((f) => (
          <div key={f.name} className="contents">
            <dt className="text-[var(--text-muted)]">{f.name}</dt>
            <dd>
              {f.values?.length ? `One of: ${f.values.join(", ")}` : capitalize(f.type)}
              {f.required && " (required)"}
              {f.description && <span className="block text-[var(--text-muted)]">{f.description}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

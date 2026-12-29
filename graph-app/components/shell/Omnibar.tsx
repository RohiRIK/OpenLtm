"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import Hit from "@/components/shell/Hit";
import { CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { api } from "@/lib/api";
import { NAV_ITEMS } from "@/lib/nav";
import { openOnMap } from "@/lib/openOnMap";
import type { FtsResult } from "@/lib/types";

const TYPING_PAUSE_MS = 200;
const MIN_LETTERS = 2;

/** Search (⌘K): finds memories by their words and jumps to screens. */
export default function Omnibar() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  /** The last answer, with the words it belongs to. */
  const [found, setFound] = useState<{ words: string; results: FtsResult[] | null }>({ words: "", results: [] });

  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key !== "k" || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      setOpen((o) => !o);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const words = query.trim();
  const searching = words.length >= MIN_LETTERS;

  useEffect(() => {
    if (!open || !searching) return;
    let alive = true;
    const timer = setTimeout(() => {
      api.searchAll(words).then(
        (results) => { if (alive) setFound({ words, results }); },
        () => { if (alive) setFound({ words, results: null }); },
      );
    }, TYPING_PAUSE_MS);
    return () => { alive = false; clearTimeout(timer); };
  }, [open, searching, words]);

  function go(href: string): void {
    setOpen(false);
    router.push(href);
  }

  function show(r: FtsResult): void {
    // Goals, decisions and progress notes are listed on the project's page.
    if (r.type === "context" && r.project_scope) return go(`/projects/${encodeURIComponent(r.project_scope)}`);
    setOpen(false);
    openOnMap(router, r.id);
  }

  const screens = NAV_ITEMS.filter(({ label }) => label.toLowerCase().includes(words.toLowerCase()));
  const results = searching ? found.results ?? [] : [];
  const answered = found.words === words;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Search"
        className="flex h-9 shrink-0 items-center gap-2 rounded-lg bg-[var(--bg-tertiary)] px-3 text-sm text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] md:w-full"
      >
        <Search className="h-4 w-4" />
        <span className="hidden flex-1 text-left md:inline">Search</span>
        <kbd className="hidden font-sans text-xs md:inline">⌘K</kbd>
      </button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Find a memory or a screen" value={query} onValueChange={setQuery} />
        <CommandList className="max-h-[60vh] p-2">
          {screens.length > 0 && (
            <CommandGroup heading="Go to">
              {screens.map(({ href, label, icon: Icon }) => (
                <CommandItem key={href} value={href} onSelect={() => go(href)} className="cursor-pointer gap-3 rounded-lg">
                  <Icon className="text-[var(--text-muted)]" />
                  {label}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {results.length > 0 && (
            <CommandGroup heading="Memories">
              {results.map((r) => (
                <CommandItem key={`${r.type}-${r.id}`} value={`${r.type}-${r.id}`} onSelect={() => show(r)} className="cursor-pointer rounded-lg">
                  <Hit text={r.content} kind={r.category} project={r.project_scope} />
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {searching && answered && results.length === 0 && (
            <p role="status" className="px-4 py-6 text-center text-sm text-[var(--text-muted)]">
              {found.results ? "No memory has these words. Ask can find it by meaning." : "The memory server did not answer."}
            </p>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { fieldClass, Note } from "@/components/Page";
import Hit from "@/components/shell/Hit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { openOnMap } from "@/lib/openOnMap";
import type { SemanticResult } from "@/lib/types";

const LIMIT = 8;
const MIN_SIMILARITY = 0.4;

/** Finds memories by meaning. Search (⌘K) finds them by their words. */
export default function AskDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [state, setState] = useState<"idle" | "asking" | "failed" | SemanticResult[]>("idle");

  async function ask(): Promise<void> {
    const text = question.trim();
    if (!text) return;
    setState("asking");
    try { setState(await api.semanticSearch(text, LIMIT, MIN_SIMILARITY)); }
    catch { setState("failed"); }
  }

  function show(id: number): void {
    setOpen(false);
    openOnMap(router, id);
  }

  const settings = <Link href="/settings" onClick={() => setOpen(false)} className="text-[var(--accent)] hover:underline">Settings</Link>;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Ask your memories"
        className="flex h-9 items-center gap-3 rounded-lg px-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] md:w-full"
      >
        <Sparkles className="h-4 w-4" />
        <span className="hidden md:inline">Ask</span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[80vh] max-w-xl content-start overflow-y-auto border-[var(--border)] bg-[var(--bg-secondary)]">
          <div>
            <DialogTitle>Ask your memories</DialogTitle>
            <DialogDescription className="mt-2">Describe what you are looking for. The memories closest in meaning come first.</DialogDescription>
          </div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="How do we handle failed payments?"
              aria-label="Your question"
              className={fieldClass}
            />
            <Button type="submit" disabled={state === "asking" || !question.trim()}>{state === "asking" ? "Asking…" : "Ask"}</Button>
          </form>
          {state === "failed" && <Note alert>The search model did not answer. Check it in {settings}.</Note>}
          {Array.isArray(state) && state.length === 0 && (
            <Note>No memory comes close. Ask needs a search model, which you choose in {settings}.</Note>
          )}
          {Array.isArray(state) && state.length > 0 && (
            <ul aria-label="Closest memories" className="-mx-3">
              {state.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => show(m.id)} className="w-full rounded-lg px-3 py-2.5 transition-colors hover:bg-[var(--bg-tertiary)]">
                    <Hit text={m.content} kind={m.category} project={m.project_scope} note={`${Math.round(m.similarity * 100)}% match`} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

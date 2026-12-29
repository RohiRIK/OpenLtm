import { useEffect, useRef } from "react";

/** Runs `close` on Escape, unless the key belongs to a field or an open dialog. */
export function useEscape(close: () => void): void {
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key !== "Escape" || document.querySelector("[role=dialog]")) return;
      if (!(e.target as HTMLElement).closest("input, textarea, select")) latest.current();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
